import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { catalogSeed, isImageArgument, filterCollections, rawEggUrl, starsFor } from "../src/lib/data";
import catalog from "../public/data/catalog.json";

const { collections, counts } = catalog;
const eggs = collections.flatMap(c => c.eggs);

test("offline seed and totals match the published catalog", () => {
  expect(catalogSeed).toEqual(catalog);
  expect(counts).toEqual({
    collections: collections.length,
    eggs: eggs.length,
    variables: eggs.flatMap(e => e.variables).length,
    images: eggs.flatMap(e => e.images).length,
  });
});

test("local mirrors and raw links agree with each egg", () => {
  for (const c of collections) for (const egg of c.eggs) {
    const mirror = JSON.parse(readFileSync(egg.local, "utf8"));
    expect(mirror.name).toBe(egg.name);
    expect(rawEggUrl(c, egg)).toBe(mirror.meta.update_url);
    expect(egg.startup).toBe(mirror.startup ?? "");
    expect(egg.variables.map(v => v.required)).toEqual(
      mirror.variables.map((v: { rules?: string }) => (v.rules ?? "").split("|").includes("required"))
    );
    expect(mirror.variables.length).toBe(egg.variables.length);
  }
});

test("documented examples use catalog URLs", () => {
  const urls = collections.flatMap(c => c.eggs.map(e => rawEggUrl(c, e)));
  for (const page of ["Docs", "Examples"]) {
    const source = readFileSync(`src/pages/${page}.tsx`, "utf8");
    const links = source.match(/https:\/\/raw\.githubusercontent\.com\/[\w./-]+\.json/g);
    expect(links?.length).toBeGreaterThan(0);
    for (const link of links!) expect(urls).toContain(link);
  }
});

test("search respects categories, whitespace, example queries and image URIs", () => {
  expect(filterCollections(collections, "all", "  ")).toEqual(collections);
  expect(filterCollections(collections, "Shell-Eggs", "")).toHaveLength(1);
  expect(filterCollections(collections, "Database-Eggs", " Redis ")).toHaveLength(1);
  expect(filterCollections(collections, "Minecraft-Eggs", "server_type")).toHaveLength(1);
  for (const c of collections) {
    const uri = c.eggs[0].images[0].uri;
    expect(filterCollections(collections, "all", uri)[0].repo).toBe(c.repo);
  }
});

test("showcase excludes nonmatching siblings without mutating the source", () => {
  const group = { ...collections[0], eggs: eggs.slice(0, 2) };
  const result = filterCollections([group], "all", eggs[1].path);
  expect(result[0].eggs).toEqual([eggs[1]]);
  expect(group.eggs).toHaveLength(2);
  expect(filterCollections([group], "missing", "")).toEqual([]);
});

test("zero live stars override the snapshot", () => {
  const c = { ...collections[0], stars: 42 };
  expect(starsFor(c, new Map())).toBe(42);
  expect(starsFor(c, new Map([[c.repo, {stars: 0, description: "", pushedAt: "", archived: false}]]))).toBe(0);
});

test("Docker command accepts the catalog images and requires one image argument", () => {
  for (const egg of eggs) for (const { uri } of egg.images) expect(isImageArgument(uri)).toBe(true);
  for (const invalid of ["", "two words", "-option"]) expect(isImageArgument(invalid)).toBe(false);
});
