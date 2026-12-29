import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stageEggs } from "../scripts/discover-eggs.mjs";

const org = "Example";
const sha = "a".repeat(40);
const tree = "b".repeat(40);
const repo = (name, extra = {}) => ({
  id: name, name, owner: { login: org }, private: false, visibility: "public",
  archived: false, default_branch: "main", ...extra,
});
const egg = JSON.stringify({
  name: "Fixture", docker_images: { Latest: "example:latest" }, startup: "x".repeat(200),
  variables: [{ default_value: 0, rules: "string|required" }, { rules: "required_if:FLAG,on" }, {}],
}) + "\n";

async function run({ pages, manifest = {}, second = pages, fail, truncated = false }) {
  const work = mkdtempSync(join(tmpdir(), "nest-fixture-"));
  const calls = [];
  let pass = 0;
  async function request(url, options) {
    expect(options.credentials).toBe("omit");
    expect(options.redirect).toBe("error");
    expect(options.headers).toBeUndefined();
    calls.push(url);
    const u = new URL(url);
    if (u.pathname === "/orgs/Example/repos") {
      expect(u.searchParams.get("type")).toBe("public");
      const page = Number(u.searchParams.get("page"));
      if (page === 1) pass++;
      const list = pass === 1 ? pages : second;
      return Response.json(list[page - 1], {
        headers: page < list.length ? { link: '<unused>; rel="next"' } : {},
      });
    }
    if (url.includes("/Empty-Eggs/commits/")) return Response.json({ message: "Git Repository is empty." }, {status: 409});
    if (fail) return new Response("", { status: 503 });
    if (url.includes("/commits/")) return Response.json({ sha, commit: { tree: { sha: tree } } });
    if (url.endsWith("/git/trees/" + tree + "?recursive=1")) {
      return Response.json({ truncated, tree: [
        ...["nested/an egg.json", "config.json", "bad.json", "README.md"].map(path =>
          ({ type: "blob", mode: "100644", path })),
        { type: "blob", mode: "120000", path: "link.json" },
      ] });
    }
    expect(u.hostname).toBe("raw.githubusercontent.com");
    expect(u.pathname).toContain("/" + sha + "/");
    if (url.endsWith("/config.json")) return Response.json({ name: "not an egg" });
    if (url.endsWith("/bad.json")) return new Response("{");
    expect(url.endsWith("/nested/an%20egg.json")).toBe(true);
    return new Response(egg);
  }
  try {
    await stageEggs({ org, ...manifest }, work, request);
    const output = readFileSync(join(work, "collections.ndjson"), "utf8");
    const mirrors = join(work, "mirrors");
    const files = readdirSync(mirrors, { recursive: true });
    for (const file of files.filter(f => f.endsWith(".json"))) {
      expect(readFileSync(join(mirrors, file), "utf8")).toBe(egg);
    }
    return { calls, files, output, collections: output ? output.split("\n").map(JSON.parse) : [] };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

test("public discovery paginates, respects manifest pins, deduplicates and filters before fetching", async () => {
  const result = await run({
    pages: [
      [repo("Hidden-Eggs", { private: true }), repo("Internal-Eggs", { visibility: "internal" }),
       repo("Unknown-Eggs", { visibility: undefined }), repo("Old-Eggs", { archived: true }),
       repo("Excluded-Eggs"), repo("Other"), repo("Wrong-Eggs", {owner:{login:"Other"}})],
      [repo("Odd"), repo("NEW-eggs"), repo("Eggs"), repo("Eggs")],
    ],
    manifest: { exclude: ["excluded-eggs"], sources: [
      { repo: "hidden-eggs" }, { repo: "Absent" }, { repo: "odd", dir: "Custom", ref: "v/2" },
      { repo: "Odd", ref: "ignored" },
    ] },
  });
  expect(result.collections.map(c => c.repo)).toEqual(["Eggs", "NEW-eggs", "Odd"]);
  expect(result.calls.filter(url => url.includes("/commits/"))).toHaveLength(3);
  expect(result.calls.join(" ")).not.toMatch(/Hidden|Internal|Unknown|Old-|Excluded|Other|Absent|Wrong/i);
  expect(result.calls.some(url => url.endsWith("/Odd/commits/v%2F2"))).toBe(true);
  expect(result.collections[2].eggs).toHaveLength(1);
  expect(result.collections[2].eggs[0].startup).toBe("x".repeat(200));
  expect(result.collections[2].eggs[0].variables.map(v => v.required)).toEqual([true, false, false]);
  expect(result.collections[2].eggs[0].variables[0].default_value).toBe("0");
  expect(result.collections[2].eggs[0].local).toBe("public/eggs/Custom/nested__an~20egg.json");
  expect(result.files.filter(f => f.endsWith(".json"))).toHaveLength(3);
});

test("removed, replaced or newly private repositories leave no staged metadata or files", async () => {
  const result = await run({ pages: [[repo("A-Eggs"), repo("B-Eggs"), repo("C-Eggs")]],
    second: [[repo("B-Eggs", {private:true}), repo("C-Eggs", {id:99})]] });
  expect(result.output).toBe("");
  expect(result.files).toEqual([]);
});

test("incomplete public snapshots fail before publication", async () => {
  const pages = [[repo("Eggs")]];
  await expect(run({ pages, truncated: true })).rejects.toThrow("Incomplete tree");
  await expect(run({ pages, fail: true })).rejects.toThrow("503");
  await expect(run({ pages, manifest: { sources: [{ repo: "Eggs", dir: "../elsewhere" }] } }))
    .rejects.toThrow("Invalid collection");
});

test("a public repository without a first commit does not block other collections", async () => {
  const result = await run({ pages: [[repo("Empty-Eggs"), repo("Active-Eggs")]] });
  expect(result.collections.map(c => c.repo)).toEqual(["Active-Eggs"]);
});
