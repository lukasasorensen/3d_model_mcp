from contextlib import ExitStack, redirect_stdout
from datetime import datetime, timedelta, timezone
from io import StringIO
import os
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "tooling/production-backups"))
import retainArchives
from retainArchives import build_plan, open_directory


NOW = datetime(2026, 11, 24, tzinfo=timezone.utc)
POSTGRES = {"name": "postgres", "pattern": "postgres-*.tar.gz"}
EXPORTS = {"name": "exports", "pattern": "volume-app-export-data-*.tar.gz"}


class BackupRetentionTest(unittest.TestCase):
    def setUp(self):
        with ExitStack() as stack:
            root = Path(stack.enter_context(tempfile.TemporaryDirectory()))
            self.local = root / "local"
            self.remote = root / "remote"
            self.local.mkdir()
            self.remote.mkdir()
            self.local_fd = stack.enter_context(open_directory(self.local))
            self.remote_fd = stack.enter_context(open_directory(self.remote))
            self.addCleanup(stack.pop_all().close)

    def put(self, group, age, *, local=True, remote=True):
        timestamp = NOW - timedelta(days=age)
        if group == POSTGRES:
            name = f"postgres-{timestamp:%Y%m%dT%H%M%SZ}-1234abcd.tar.gz"
        else:
            name = f"volume-app-export-data-{int(timestamp.timestamp())}.tar.gz"
        if local:
            (self.local / name).write_text(name)
        if remote:
            (self.remote / name).write_text(name)
        return name

    def plan(self, group):
        return build_plan(
            group["name"], self.local_fd, self.remote_fd, group, NOW.timestamp(), 7, 30
        )

    def test_prunes_copied_postgres_and_keeps_untransferred_archive(self):
        self.put(POSTGRES, 1)
        self.put(POSTGRES, 2)
        recent_nas = self.put(POSTGRES, 8)
        expired_nas = self.put(POSTGRES, 31)
        untransferred = self.put(POSTGRES, 32, remote=False)
        (self.local / "postgres-manual.tar.gz").touch()
        self.assertEqual(self.plan(POSTGRES), ([recent_nas, expired_nas], [expired_nas]))
        self.assertTrue((self.local / untransferred).exists())

    def test_expires_only_nas_exports_the_transfer_will_not_recreate(self):
        self.put(EXPORTS, 1)
        self.put(EXPORTS, 2)
        self.put(EXPORTS, 31)
        expired = self.put(EXPORTS, 32, local=False)
        self.assertEqual(self.plan(EXPORTS), ([], [expired]))

    def test_stops_if_verified_copies_are_missing_or_corrupt(self):
        recent = self.put(POSTGRES, 1)
        self.put(POSTGRES, 31)
        with self.assertRaisesRegex(RuntimeError, "recent local/NAS pairs"):
            self.plan(POSTGRES)
        self.put(POSTGRES, 2)
        (self.remote / recent).write_text("different bytes")
        with self.assertRaisesRegex(RuntimeError, "checksums differ"):
            self.plan(POSTGRES)

    def test_does_not_follow_an_archive_symlink(self):
        self.put(POSTGRES, 1)
        self.put(POSTGRES, 2)
        name = self.put(POSTGRES, 31, remote=False)
        (self.remote / name).symlink_to(self.local / name)
        with self.assertRaisesRegex(RuntimeError, "Unexpected backup file type"):
            self.plan(POSTGRES)


class RetentionRunTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name).resolve()
        self.mount = self.root / "nas"
        self.config = {"mount": str(self.mount), "share": "//fixture/backups", "sources": []}

        self.remote_dirs = {self.mount, self.mount / "coolify"}
        self.files = {}
        for group in (POSTGRES, EXPORTS):
            name = group["name"]
            local = self.root / name
            remote = self.mount / "coolify" / name
            local.mkdir()
            remote.mkdir(parents=True, exist_ok=True)
            self.remote_dirs.add(remote)
            self.config["sources"].append({**group, "directory": str(local)})
            for age in (1, 2, 8, 31):
                instant = datetime.now(timezone.utc) - timedelta(days=age)
                archive = (
                    f"postgres-{instant:%Y%m%dT%H%M%SZ}-1234abcd.tar.gz"
                    if group == POSTGRES
                    else f"volume-app-export-data-{int(instant.timestamp())}.tar.gz"
                )
                local_path, remote_path = local / archive, remote / archive
                if group == POSTGRES or age < 31:
                    local_path.write_text(archive)
                remote_path.write_text(archive)
                self.files[(name, age)] = (local_path, remote_path)

    def run_job(self, *, apply, mount_check=None):
        real_fstat = os.fstat
        remote_inodes = {path.stat().st_ino for path in self.remote_dirs}

        def separate_filesystems(fd):
            info = real_fstat(fd)
            if info.st_ino in remote_inodes:
                return SimpleNamespace(st_dev=-1)
            return info

        with (
            patch.object(retainArchives, "BACKUP_LOCKS", (self.root / "postgres.lock", self.root / "transfer.lock")),
            patch.object(retainArchives, "verify_mount", side_effect=mount_check) as mounts,
            patch.object(retainArchives.os, "fstat", side_effect=separate_filesystems),
            redirect_stdout(StringIO()) as report,
        ):
            retainArchives.run_retention(self.config, 7, 30, apply)
            return mounts.call_count, report.getvalue()

    def test_report_and_apply_against_disposable_files(self):
        before = set(self.root.rglob("*.tar.gz"))
        checks, report = self.run_job(apply=False)
        self.assertEqual(checks, 1)
        self.assertIn("Planned removals: 4", report)
        self.assertEqual(set(self.root.rglob("*.tar.gz")), before)

        checks, report = self.run_job(apply=True)
        self.assertEqual(checks, 2)
        self.assertIn("Removed: 4", report)
        expected = {
            self.files[("postgres", 8)][0],
            *self.files[("postgres", 31)],
            self.files[("exports", 31)][1],
        }
        self.assertEqual(before - set(self.root.rglob("*.tar.gz")), expected)

    def test_mount_loss_before_apply_preserves_all_archives(self):
        before = set(self.root.rglob("*.tar.gz"))
        with self.assertRaisesRegex(RuntimeError, "NAS disconnected"):
            self.run_job(apply=True, mount_check=[None, RuntimeError("NAS disconnected")])
        self.assertEqual(set(self.root.rglob("*.tar.gz")), before)

    def test_checksum_failure_preserves_eligible_archives_across_groups(self):
        self.files[("exports", 1)][1].write_text("damaged copy")
        before = set(self.root.rglob("*.tar.gz"))
        with self.assertRaisesRegex(RuntimeError, "checksums differ"):
            self.run_job(apply=True)
        self.assertEqual(set(self.root.rglob("*.tar.gz")), before)
