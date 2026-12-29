import { useEffect, useState } from "react";
import type { Catalog, LiveRepo } from "./types";
import { catalogSeed } from "./data";

export function useNestData() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [liveState, setLiveState] = useState<"pending" | "live" | "fallback">("pending");
  const [live, setLive] = useState(new Map<string, LiveRepo>());

  useEffect(() => {
    let controller: AbortController;

    const pull = async () => {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      try {
        const res = await fetch("./data/catalog.json", { signal, cache: "no-store" });
        if (!res.ok) throw new Error(`catalog.json HTTP ${res.status}`);
        const data = (await res.json()) as Catalog;
        if (signal.aborted) return;
        setCatalog(data);
        setError(null);
      } catch (e) {
        if (signal.aborted) return;
        setLive(new Map());
        setLiveState("fallback");
        setError(e instanceof Error ? e.message : String(e));
        return;
      }

      // live pass: merge fresh org metadata over the synced catalog
      try {
        const res = await fetch(`https://api.github.com/orgs/${catalogSeed.org}/repos?type=public&per_page=100`, {
          signal, cache: "no-store", credentials: "omit", redirect: "error",
        });
        if (!res.ok) throw new Error(`GitHub API HTTP ${res.status}`);
        const repos = (await res.json()) as Array<Record<string, unknown>>;
        const map = new Map<string, LiveRepo>();
        for (const r of repos) {
          if (r.private !== false || r.visibility !== "public" || r.archived !== false) continue;
          map.set(r.name as string, {
            stars: r.stargazers_count as number,
            description: (r.description as string) || "",
            pushedAt: r.pushed_at as string,
            archived: r.archived as boolean,
          });
        }
        if (!signal.aborted) {
          setLive(map);
          setLiveState("live");
        }
      } catch {
        if (signal.aborted) return;
        setLive(new Map());
        setLiveState("fallback");
      }
    };

    pull();
    // keep the page live while it stays open: re-pull every 5 minutes
    const timer = setInterval(pull, 5 * 60 * 1000);

    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);

  return { catalog, error, live, liveState };
}
