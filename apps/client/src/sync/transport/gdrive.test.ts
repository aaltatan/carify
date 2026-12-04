import { describe, expect, it } from "vitest";
import { googleDriveTransport } from "./gdrive";
import { RetryLater } from "./transport";

/** Just enough of the Drive v3 API for the transport: files by id, names may repeat. */
function fakeDrive() {
  const files = new Map<string, { name: string; body: string }>();

  let next = 0;

  const state = { calls: [] as string[], expireOnce: false, throttle: false };

  const json = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), { status, headers: { Date: new Date().toUTCString() } });

  const fetch = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));

    const method = init.method ?? "GET";

    const auth = new Headers(init.headers).get("Authorization");

    state.calls.push(`${method} ${url.pathname}`);

    if (state.throttle) {
      return new Response("", { status: 429, headers: { "Retry-After": "7" } });
    }

    if (state.expireOnce && auth === "Bearer old") {
      return new Response("", { status: 401 });
    }

    const id = url.pathname.split("/").at(-1) ?? "";

    if (url.pathname.startsWith("/upload/") && method === "POST") {
      const parts = String(init.body).split(/--carify[^\r]*\r\n/);

      const meta = JSON.parse(parts[1].split("\r\n\r\n")[1].trim()) as { name: string };

      const body = parts[2].split("\r\n\r\n")[1].replace(/\r\n--carify.*--$/s, "");

      const newId = `f${++next}`;

      files.set(newId, { name: meta.name, body });

      return json({ id: newId });
    }

    if (url.pathname.startsWith("/upload/") && method === "PATCH") {
      const file = files.get(id);

      if (!file) {
        return json({}, 404);
      }

      file.body = String(init.body);

      return json({ id });
    }

    if (method === "DELETE") {
      return files.delete(id) ? new Response(null, { status: 204 }) : json({}, 404);
    }

    if (url.searchParams.get("alt") === "media") {
      const file = files.get(id);

      return file ? new Response(file.body) : json({}, 404);
    }

    // List: only "trashed = false" and "name = '…' and trashed = false" are used.
    const match = /^name = '((?:[^'\\]|\\.)*)'/.exec(url.searchParams.get("q") ?? "");

    const name = match?.[1].replace(/\\(.)/g, "$1");

    const found = [...files]
      .filter(([, f]) => name === undefined || f.name === name)
      .map(([fid, f]) => ({ id: fid, name: f.name }));

    return json({ files: found });
  };

  return { files, state, fetch: fetch as typeof globalThis.fetch };
}

const setup = () => {
  const drive = fakeDrive();

  let current = "old";

  const transport = googleDriveTransport({
    fetch: drive.fetch,
    token: async (force) => {
      if (force) {
        current = "new";
      }

      return current;
    },
  });

  return { drive, transport };
};

describe("googleDriveTransport", () => {
  it("creates, reads, lists, overwrites and removes files by path", async () => {
    const { transport } = setup();

    expect(await transport.create("log/dev1/0000000001.json", '{"a":1}')).toBe("created");

    expect(await transport.create("log/dev1/0000000001.json", '{"a":2}')).toBe("exists");

    await transport.create("log/dev2/0000000001.json", "{}");

    await transport.put("devices/dev1.json", '{"v":1}');

    await transport.put("devices/dev1.json", '{"v":2}');

    expect(await transport.read("log/dev1/0000000001.json")).toBe('{"a":1}');

    expect(await transport.read("devices/dev1.json")).toBe('{"v":2}');

    expect(await transport.read("snapshots/none.json")).toBeNull();

    expect((await transport.list("log")).sort()).toEqual(["dev1", "dev2"]);

    expect(await transport.list("log/dev1")).toEqual(["0000000001.json"]);

    expect(await transport.list("nothing")).toEqual([]);

    await transport.remove("log/dev1/0000000001.json");

    await transport.remove("log/dev1/0000000001.json");

    expect(await transport.list("log")).toEqual(["dev2"]);
  });

  it("handles quotes in names", async () => {
    const { transport } = setup();

    await transport.put("odd/it's.json", "x");

    expect(await transport.read("odd/it's.json")).toBe("x");
  });

  it("removes every copy of a name", async () => {
    const { drive, transport } = setup();

    drive.files.set("x1", { name: "log/a/1.json", body: "1" });

    drive.files.set("x2", { name: "log/a/1.json", body: "1" });

    await transport.remove("log/a/1.json");

    expect(drive.files.size).toBe(0);
  });

  it("gets a fresh token once after a 401", async () => {
    const { drive, transport } = setup();

    drive.state.expireOnce = true;

    expect(await transport.list("log")).toEqual([]);
  });

  it("asks the caller to wait when throttled", async () => {
    const { drive, transport } = setup();

    drive.state.throttle = true;

    await expect(transport.read("a.json")).rejects.toEqual(new RetryLater(7));
  });
});
