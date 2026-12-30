import * as z from "zod/v4";
import {
  canonicalModelFiles,
  modelFilesSchema,
  modelFilesPresentation,
  type ModelFiles,
} from "../modelFiles.schema.js";
import {
  modelFileOperationSchema,
  type ModelFileOperation,
} from "../modelFileOperations.schema.js";

type Draft = Extract<ModelFiles, { version: 2 }>;
type Operations = { [O in ModelFileOperation as O["op"]]: O };
type Handlers = {
  [K in keyof Operations]: (
    draft: Draft,
    operation: Operations[K],
    index: number,
  ) => void;
};

function fail(message: string, index: number): never {
  throw new z.ZodError([
    { code: "custom", message, path: ["operations", index] },
  ]);
}
function requireTarget<T extends { id: string }>(
  items: T[],
  id: string,
  kind: "File" | "Object",
  index: number,
): T {
  return (
    items.find((item) => item.id === id) ??
    fail(`${kind} ID does not exist.`, index)
  );
}
function without(ids: string[], id: string): string[] {
  return ids.filter((value) => value !== id);
}
function visibility(hidden: string[], id: string, visible: boolean): string[] {
  const next = without(hidden, id);
  if (!visible) next.push(id);
  return next;
}

const handlers: Handlers = {
  reorder_files({ presentation }, { ids }) {
    presentation.fileOrder = ids;
  },
  create_file({ files, presentation }, { file }, index) {
    if (files.some((item) => item.id === file.id))
      fail("File ID already exists.", index);
    files.push(file);
    presentation.fileOrder.push(file.id);
  },
  update_file({ files }, { id, body }, index) {
    requireTarget(files, id, "File", index).body = body;
  },
  rename_file({ files }, { id, name }, index) {
    requireTarget(files, id, "File", index).name = name;
  },
  remove_file({ files, presentation }, { id }, index) {
    const file = requireTarget(files, id, "File", index);
    files.splice(files.indexOf(file), 1);
    presentation.fileOrder = without(presentation.fileOrder, id);
    presentation.hiddenFileIds = without(presentation.hiddenFileIds, id);
  },
  set_file_visibility({ files, presentation }, { id, visible }, index) {
    requireTarget(files, id, "File", index);
    presentation.hiddenFileIds = visibility(
      presentation.hiddenFileIds,
      id,
      visible,
    );
  },
  reorder_objects({ presentation }, { ids }) {
    presentation.objectOrder = ids;
  },
  create_object({ objects, presentation, composition }, { object }, index) {
    if (objects.some((item) => item.id === object.id))
      fail("Object ID already exists.", index);
    objects.push(object);
    presentation.objectOrder.push(object.id);
    composition.objectIds.push(object.id);
  },
  update_object({ objects }, { id, fileId }, index) {
    requireTarget(objects, id, "Object", index).fileId = fileId;
  },
  rename_object({ objects }, { id, name }, index) {
    requireTarget(objects, id, "Object", index).name = name;
  },
  set_object_transform({ objects }, { id, transform }, index) {
    requireTarget(objects, id, "Object", index).transform = transform;
  },
  remove_object({ objects, presentation, composition }, { id }, index) {
    const object = requireTarget(objects, id, "Object", index);
    if (
      composition.operation === "difference" &&
      composition.objectIds[0] === id
    )
      fail(
        "The difference base cannot be removed; propose an explicit new composition instead.",
        index,
      );
    objects.splice(objects.indexOf(object), 1);
    presentation.objectOrder = without(presentation.objectOrder, id);
    presentation.hiddenObjectIds = without(presentation.hiddenObjectIds, id);
    composition.objectIds = without(composition.objectIds, id);
  },
  set_object_visibility({ objects, presentation }, { id, visible }, index) {
    requireTarget(objects, id, "Object", index);
    presentation.hiddenObjectIds = visibility(
      presentation.hiddenObjectIds,
      id,
      visible,
    );
  },
};
function applyOperation<K extends keyof Operations>(
  draft: Draft,
  operation: Operations[K] & { op: K },
  index: number,
): void {
  handlers[operation.op](draft, operation, index);
}

/** References may be temporarily incomplete within the private draft. */
export function applyModelFileOperations(
  snapshot: ModelFiles,
  operations: readonly ModelFileOperation[],
): ModelFiles {
  const draft: Draft = {
    version: 2,
    files: structuredClone(snapshot.files),
    objects: structuredClone(snapshot.objects),
    composition: structuredClone(snapshot.composition),
    presentation: modelFilesPresentation(snapshot),
  };
  operations.forEach((raw, index) =>
    applyOperation(draft, modelFileOperationSchema.parse(raw), index),
  );
  return canonicalModelFiles(modelFilesSchema.parse(draft));
}
export function modelFileState(snapshot: ModelFiles): {
  version: 1 | 2;
  files: { id: string; name: string }[];
  objects: ModelFiles["objects"];
  composition: ModelFiles["composition"];
  presentation: ReturnType<typeof modelFilesPresentation>;
} {
  return {
    version: snapshot.version,
    files: snapshot.files.map(({ id, name }) => ({ id, name })),
    objects: structuredClone(snapshot.objects),
    composition: structuredClone(snapshot.composition),
    presentation: modelFilesPresentation(snapshot),
  };
}
