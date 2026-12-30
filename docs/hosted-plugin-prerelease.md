# Hosted plugin prereleases

[Prepare hosted plugin prerelease](../.github/workflows/hosted-plugin-release.yml)
publishes the hosted Codex and Claude Code catalogs to
[theoryfoundry-plugins](https://github.com/lukasasorensen/theoryfoundry-plugins)
and attaches both ZIPs to a GitHub prerelease. It runs only on manual dispatch.
It does not deploy the site, publish the local worker or submit a directory listing.

## One-time setup

1. Merge through `develop` and promote through `master` with the usual separate
   approvals. GitHub [requires the workflow on the default branch](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
   before manual dispatch. Dry runs need no publishing credential.
2. In the application repository create a `hosted-plugin-release` environment.
   Limit deployments to the branch `master` and configure a required reviewer
   where available. Protect changes to the workflow and release tooling through
   normal code review.
3. Add the environment secret `PLUGIN_DISTRIBUTION_TOKEN`. Use a fine-grained
   GitHub token restricted to `lukasasorensen/theoryfoundry-plugins` with
   Contents read and write. Use a short expiry and rotate before it expires.
   Keep it out of repository-wide secrets. The workflow's own token can only
   read the application repository. The publisher needs permission to fast-forward
   public `main`, create a version tag and upload release assets. If public
   branch rules prevent that, stop and review the publication process.
4. Public `main` must already contain both single-plugin catalogs. The next
   version must exceed the Claude catalog version. If the catalogs gain other
   plugins, the workflow stops to avoid overwriting their entries.

## Prepare and publish

1. Check the promoted application's deployment and OAuth compatibility. Review
   [publication metadata](../plugins/theoryfoundry/publication.metadata.json),
   especially the reviewer recording. The workflow keeps the existing recording
   URL, so keep the referenced asset available. Replace an obsolete recording
   through a separate reviewed change before dispatch.
2. In **Actions → Prepare hosted plugin prerelease → Run workflow**, select
   **master**. Leave **publish** unchecked and the version blank. Inspect the
   staged diff summary, SHA-256 values and downloadable candidate. Check the
   two catalogs, the five skills in each client and the public metadata. The
   readiness report lists manual checks, not their live status.
3. When ready to publish, dispatch again from the same commit. Check **publish**
   and enter the exact root `package.json` version without a leading `v`.
   This run builds its own candidate. Before approving publication, compare the
   application commit, public `main` commit, version and package hashes with
   the rehearsal.
4. The preparation job runs `pnpm verify` and `pnpm pack:plugins --release`.
   It checks both archive inventories and file contents. The publishing job
   retrieves the same run's artifact by ID and verifies both its digest and the
   public `main` commit recorded during preparation before using the write token.
   Only the two generated catalogs and allowlisted files go into Git.
   The job pushes public `main` and its annotated tag atomically,
   creates the prerelease and byte-compares anonymous downloads with both ZIPs.
5. Install the public tag in disposable Codex and Claude Code profiles and
   confirm skill discovery. Record the application commit, workflow run, public
   tag, asset hashes and client results in THE-44 and the project changelog.
   Follow [directory submission](plugin-release.md#public-directory-submission)
   and [live acceptance](plugin-acceptance.md#live-client-acceptance) separately.

## Artifact visibility

This repository is public. [Signed-in GitHub users with read access](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts)
can download the full candidate for 14 days, including dry runs and runs awaiting
approval. Keep credentials, reviewer account details and private files out of the
candidate, logs and run summary. Environment approval controls publication only.

## Recovery

- Before the push, fix the failed check and repeat from current `master`.
  A missing secret, wrong confirmation, stale source, reused tag, downgrade
  or conflicting public push stops publication. If public `main` changed during
  approval, review the intervening changes and prepare a fresh run before
  publishing. Never force a tag or branch.
- The public push and GitHub release are separate operations. If a run fails
  after the push, inspect public `main`, the tag and any draft before retrying.
  Re-running the workflow will reject that tag. Retrieve the original run's
  artifact within 14 days, verify its hashes and compare the generated files
  with the tag. If the tag is correct, finish the matching draft or create a
  prerelease on that existing tag with the two original ZIPs. Download and
  compare both assets anonymously. Attach only the two client ZIPs.
- If only anonymous verification failed, retry those downloads first. If a
  published file is incorrect or the original bytes cannot be established,
  prepare a new reviewed version and retain the original release history.
