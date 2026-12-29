import type { Collection, Egg, LiveRepo } from "./types";
import { catalogSeed } from "../../generated/catalog.seed";

export { catalogSeed };

export function starsFor(c: Collection, live: Map<string, LiveRepo>) {
  return live.get(c.repo)?.stars ?? c.stars;
}

export function pushedFor(c: Collection, live: Map<string, LiveRepo>) {
  return live.get(c.repo)?.pushedAt ?? c.pushed_at;
}

export function describeFor(c: Collection, live: Map<string, LiveRepo>) {
  return live.get(c.repo)?.description || c.description;
}

function eggHay(c: Collection, e: Egg) {
  return [
    e.name,
    e.description,
    e.path,
    c.repo,
    ...c.topics,
    ...e.variables.map((v) => `${v.name} ${v.env_variable}`),
    ...e.images.map((i) => i.name + " " + i.uri),
  ]
    .join(" ")
    .toLowerCase();
}

export function filterCollections(collections: Collection[], tab: string, query: string) {
  const term = query.trim().toLowerCase();
  return collections
    .filter((c) => tab === "all" || c.repo === tab)
    .map((c) => term ? { ...c, eggs: c.eggs.filter((e) => eggHay(c, e).includes(term)) } : c)
    .filter((c) => c.eggs.length > 0);
}

export function rawEggUrl(collection: Collection, egg: Egg) {
  const path = [collection.repo, collection.default_branch || "main", egg.path]
    .join("/").split("/").map(encodeURIComponent).join("/");
  return "https://raw.githubusercontent.com/" + encodeURIComponent(catalogSeed.org) + "/" + path;
}

export function isImageArgument(uri: string) {
  return /^[a-z0-9][a-z0-9._/:@-]*$/i.test(uri);
}
