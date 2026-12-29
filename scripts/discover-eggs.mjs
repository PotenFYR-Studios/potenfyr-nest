import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const api = "https://api.github.com";
const slug = /^[a-z0-9_-][a-z0-9_.-]*$/i;

async function get(request, url, allowEmptyRepo = false) {
  const response = await request(url, {
    redirect: "error",
    credentials: "omit",
    signal: AbortSignal.timeout(30000),
  });
  if (allowEmptyRepo && response.status === 409 && (await response.json()).message === "Git Repository is empty.") return null;
  if (!response.ok) throw new Error(`Public GitHub fetch failed (HTTP ${response.status})`);
  return response;
}

async function discover(org, manifest, request) {
  const sources = new Map();
  for (const entry of manifest.sources ?? []) {
    const key = entry.repo.toLowerCase();
    if (!sources.has(key)) sources.set(key, entry);
  }
  const excluded = new Set((manifest.exclude ?? []).map(name => name.toLowerCase()));
  const selected = new Map();
  for (let page = 1; ; page++) {
    const url = `${api}/orgs/${org}/repos?type=public&sort=full_name&per_page=100&page=${page}`;
    const response = await get(request, url);
    const repos = await response.json();
    if (!Array.isArray(repos)) throw new Error("Invalid repository listing");
    for (const r of repos) {
      if (r.private !== false || r.visibility !== "public" || r.archived !== false ||
          r.disabled || r.owner?.login?.toLowerCase() !== org.toLowerCase()) continue;
      if (!r.id) throw new Error("Missing public repository identity");
      const key = r.name.toLowerCase();
      if (excluded.has(key) || (!sources.has(key) && !/(^|-)eggs$/.test(key))) continue;
      const { dir = r.name, ref = r.default_branch } = sources.get(key) ?? {};
      if (!slug.test(r.name) || typeof dir !== "string" || !slug.test(dir) || typeof ref !== "string" || !ref || ref === "." || ref === "..") {
        throw new Error("Invalid collection configuration");
      }
      selected.set(key, { r, dir, ref });
    }
    if (!response.headers.get("link")?.includes('rel="next"')) break;
  }
  return selected;
}

function summarize(data, path, local) {
  const text = value => String(value ?? "");
  const clip = (s, n) => s.length > n ? s.slice(0, n - 3) + "..." : s;
  return {
    path, local, name: data.name,
    description: clip(text(data.description).replace(/[\n\r\t]+/g, " "), 220),
    author: text(data.author), exported_at: text(data.exported_at),
    images: Object.entries(data.docker_images).map(([name, uri]) => ({ name, uri })),
    variables: (Array.isArray(data.variables) ? data.variables : []).filter(Boolean).map(v => ({
      name: text(v.name), env_variable: text(v.env_variable), default_value: text(v.default_value),
      required: text(v.rules).split("|").includes("required"),
    })),
    features: Array.isArray(data.features) ? data.features.map(text) : [],
    startup: text(data.startup),
  };
}

async function harvest(org, { r, dir, ref }, request) {
  const repo = r.name;
  const base = `${api}/repos/${org}/${repo}`;
  const response = await get(request, `${base}/commits/${encodeURIComponent(ref)}`, true);
  if (!response) return null;
  const commit = await response.json();
  const sha = commit.sha;
  const tree = commit.commit?.tree?.sha;
  if (![sha, tree].every(s => /^[a-f0-9]{40}$/.test(s))) throw new Error("Invalid revision");
  const listing = await (await get(request, `${base}/git/trees/${tree}?recursive=1`)).json();
  if (listing.truncated !== false || !Array.isArray(listing.tree)) throw new Error("Incomplete tree");
  const files = new Map();
  const eggs = [];
  const paths = listing.tree.filter(f => f.type === "blob" && /^100(644|755)$/.test(f.mode)
    && /\.json$/i.test(f.path)).map(f => f.path).sort();
  for (const path of paths) {
    const parts = path.split("/");
    if (parts.some(p => !p || p === "." || p === "..")) throw new Error("Invalid egg path");
    const url = `https://raw.githubusercontent.com/${org}/${repo}/${sha}/${parts.map(encodeURIComponent).join("/")}`;
    const bytes = Buffer.from(await (await get(request, url)).arrayBuffer());
    let data;
    try { data = JSON.parse(bytes.toString("utf8")); } catch { continue; }
    const images = data?.docker_images;
    if (typeof data?.name !== "string" || !data.name.trim() || !images ||
        typeof images !== "object" || Array.isArray(images) ||
        Object.values(images).some(uri => typeof uri !== "string")) continue;
    const file = encodeURIComponent(path).replaceAll("~", "%7E").replaceAll("__", "%5F%5F")
      .replaceAll("%2F", "__").replaceAll("%", "~");
    if (files.has(file)) throw new Error("Duplicate mirror path");
    files.set(file, bytes);
    eggs.push(summarize(data, path, `public/eggs/${dir}/${file}`));
  }
  const collection = {
    default_branch: ref, description: r.description ?? "", forks: r.forks_count,
    homepage: r.homepage ?? "", language: r.language ?? "", license: r.license?.spdx_id ?? "",
    open_issues: r.open_issues_count, pushed_at: r.pushed_at ?? "", repo, stars: r.stargazers_count,
    topics: r.topics ?? [], url: `https://github.com/${org}/${repo}`, upstream_sha: sha, eggs,
  };
  return { collection, files };
}

// The caller supplies an empty staging directory. Never copy repository trees into public/.
export async function stageEggs(manifest, work, request = fetch) {
  const org = manifest.org;
  if (typeof org !== "string" || !slug.test(org)) throw new Error("Invalid organization");
  const selected = await discover(org, manifest, request);
  const results = new Map();
  for (const key of [...selected.keys()].sort()) {
    try {
      results.set(key, await harvest(org, selected.get(key), request));
    } catch (error) {
      results.set(key, { error });
    }
  }
  // Recheck visibility after fetching, including manifest sources and failed requests.
  const current = await discover(org, manifest, request);
  const collections = [];
  const dirs = new Set();
  mkdirSync(join(work, "mirrors"), { recursive: true });
  for (const [key, result] of results) {
    const { dir, r } = selected.get(key);
    if (!result || !current.has(key) || current.get(key).r.id !== r.id) continue;
    if (result.error) throw result.error;
    if (dirs.has(dir.toLowerCase())) throw new Error("Duplicate mirror directory");
    dirs.add(dir.toLowerCase());
    const target = join(work, "mirrors", dir);
    mkdirSync(target);
    for (const [file, bytes] of result.files) writeFileSync(join(target, file), bytes, { flag: "wx" });
    collections.push(result.collection);
  }
  writeFileSync(join(work, "collections.ndjson"), collections.map(c => JSON.stringify(c)).join("\n"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const manifest = JSON.parse(readFileSync(process.env.GH_EGGS_MANIFEST || "egg-sources.json", "utf8"));
  manifest.org = process.env.GH_EGGS_ORG || manifest.org || "PotenFYR-Studios";
  await stageEggs(manifest, process.argv[2]);
}
