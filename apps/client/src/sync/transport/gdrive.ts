import { z } from "zod";
import { RetryLater, type Transport } from "./transport";

const API = "https://www.googleapis.com/drive/v3/files";

const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";

const FileList = z.object({
  files: z.array(z.object({ id: z.string(), name: z.string() })),
  nextPageToken: z.string().optional(),
});

const Created = z.object({ id: z.string() });

export type GoogleDriveOptions = {
  fetch: typeof globalThis.fetch;
  /** A valid access token; `force` asks for a fresh one after a 401. */
  token: (force: boolean) => Promise<string>;
  /** Called with server time minus device time (ms), from each response's Date header. */
  onSkew?: (ms: number) => void;
};

/** Drive query strings quote with '...': escape backslashes and quotes. */
const quote = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

/**
 * The app's hidden folder in the user's Google Drive (`appDataFolder`, only this app can see it).
 * Drive addresses files by id, not path, so every file sits directly in the folder and its name is
 * the whole relative path (`log/<device>/<seq>.json`); "folders" are name prefixes.
 */
export function googleDriveTransport({ fetch, token, onSkew }: GoogleDriveOptions): Transport {
  async function call(url: string, init: RequestInit = {}, retried = false): Promise<Response> {
    const res = await fetch(url, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${await token(retried)}` },
    });

    const date = res.headers.get("Date");

    if (date && onSkew) {
      onSkew(Date.parse(date) - Date.now());
    }

    if (res.status === 401 && !retried) {
      return call(url, init, true);
    }

    // Drive reports throttling as 429, or as 403 with a rate-limit reason.
    if (
      res.status === 429 ||
      res.status === 503 ||
      (res.status === 403 && /rateLimitExceeded/.test(await res.clone().text()))
    ) {
      throw new RetryLater(Number(res.headers.get("Retry-After")) || 30);
    }

    return res;
  }

  async function ok(res: Response, what: string) {
    if (!res.ok) {
      throw new Error(`Google Drive ${what} failed: HTTP ${res.status} ${await res.text()}`);
    }

    return res;
  }

  /** Files in the app folder matching the query (all files without one), oldest first. */
  async function find(q?: string) {
    const files: z.infer<typeof FileList>["files"] = [];

    let pageToken: string | undefined;

    do {
      const params = new URLSearchParams({
        spaces: "appDataFolder",
        fields: "nextPageToken,files(id,name)",
        pageSize: "1000",
        orderBy: "createdTime",
      });

      if (q) {
        params.set("q", q);
      }

      if (pageToken) {
        params.set("pageToken", pageToken);
      }

      const page = FileList.parse(await (await ok(await call(`${API}?${params}`), "list")).json());

      files.push(...page.files);

      pageToken = page.nextPageToken;
    } while (pageToken);

    return files;
  }

  const byName = (path: string) => find(`name = ${quote(path)} and trashed = false`);

  async function upload(path: string, body: string) {
    const boundary = `carify${crypto.randomUUID()}`;

    const metadata = JSON.stringify({ name: path, parents: ["appDataFolder"] });

    const res = await call(`${UPLOAD}?uploadType=multipart&fields=id`, {
      method: "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body:
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
        `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`,
    });

    Created.parse(await (await ok(res, "upload")).json());
  }

  return {
    async list(folder) {
      // shortcut: lists every file in the app folder and filters here (Drive can't query by name
      // prefix). Fine while clean-up keeps it to a few hundred files.
      const prefix = `${folder}/`;

      const names = (await find("trashed = false"))
        .filter((f) => f.name.startsWith(prefix))
        .map((f) => f.name.slice(prefix.length).split("/")[0]);

      return [...new Set(names)];
    },

    async read(path) {
      const [file] = await byName(path);

      if (!file) {
        return null;
      }

      const res = await call(`${API}/${file.id}?alt=media`);

      if (res.status === 404) {
        return null;
      }

      return (await ok(res, "read")).text();
    },

    async create(path, body) {
      // Drive allows two files with one name, so check first. Only this device writes its files, so
      // nobody else can create the same name in between.
      if ((await byName(path)).length > 0) {
        return "exists";
      }

      await upload(path, body);

      return "created";
    },

    async put(path, body) {
      const [file] = await byName(path);

      if (!file) {
        await upload(path, body);

        return;
      }

      await ok(
        await call(`${UPLOAD}/${file.id}?uploadType=media&fields=id`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body,
        }),
        "upload",
      );
    },

    async remove(path) {
      // Every copy, in case an upload that timed out had landed after all.
      for (const file of await byName(path)) {
        const res = await call(`${API}/${file.id}`, { method: "DELETE" });

        if (res.status !== 404) {
          await ok(res, "delete");
        }
      }
    },
  };
}
