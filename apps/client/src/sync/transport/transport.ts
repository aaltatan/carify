/**
 * Cloud storage as the sync engine sees it: plain files under the app folder, addressed by relative
 * path (`log/<device>/<seq>.json`). Google Drive (gdrive.ts) is the implementation.
 */
export interface Transport {
  /** Names of the files or folders directly inside `folder`; empty if the folder doesn't exist. */
  list(folder: string): Promise<string[]>;
  /** The file's text, or null if it doesn't exist. */
  read(path: string): Promise<string | null>;
  /** Creates a new file, never overwriting: "exists" if the name is already taken. */
  create(path: string, body: string): Promise<"created" | "exists">;
  /** Creates or replaces a file (only ever one this device owns). */
  put(path: string, body: string): Promise<void>;
  /** Deletes a file; fine if it's already gone. */
  remove(path: string): Promise<void>;
}

/** Thrown when storage asks us to slow down (HTTP 429/503); the caller waits `seconds`. */
export class RetryLater extends Error {
  constructor(readonly seconds: number) {
    super(`Retry after ${seconds} s`);
  }
}

/** In-memory storage, for tests. */
export function memoryTransport(files = new Map<string, string>()): Transport & { files: Map<string, string> } {
  const children = (folder: string) =>
    new Set(
      [...files.keys()].filter((p) => p.startsWith(`${folder}/`)).map((p) => p.slice(folder.length + 1).split("/")[0]),
    );

  return {
    files,
    list: async (folder) => [...children(folder)],
    read: async (path) => files.get(path) ?? null,
    async create(path, body) {
      if (files.has(path)) {
        return "exists";
      }

      files.set(path, body);

      return "created";
    },
    put: async (path, body) => void files.set(path, body),
    remove: async (path) => void files.delete(path),
  };
}
