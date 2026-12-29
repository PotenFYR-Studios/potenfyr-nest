import { useState } from "react";
import { Terminal } from "lucide-react";
import { isImageArgument, rawEggUrl } from "../lib/data";
import type { Catalog } from "../lib/types";
import { CodeBlock } from "./CodeBlock";
import { BorderBeam } from "./magicui";

export function QuickInstallBar({ catalog }: { catalog: Catalog }) {
  const [selected, setSelected] = useState("");
  const [mode, setMode] = useState("curl");
  const eggs = catalog.collections.flatMap((c) =>
    c.eggs.map((egg) => ({ egg, url: rawEggUrl(c, egg) }))
  );
  const current = eggs.find(({ url }) => url === selected) ?? eggs[0];
  if (!current) return null;

  const image = current.egg.images[0]?.uri;
  const options = [
    { label: "curl", code: `curl -fsSLO "${current.url}"` },
    { label: "Import URL", code: current.url },
  ];
  if (image && isImageArgument(image)) options.push({ label: "Docker", code: `docker pull ${image}` });
  const active = options.find(({ label }) => label === mode) ?? options[0];

  return (
    <div className="relative rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-6">
      <BorderBeam className="motion-reduce:hidden" />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h3 className="flex items-center gap-2 font-semibold text-white">
          <Terminal className="size-5 text-[#c3b5fc]" aria-hidden />
          Quick install
        </h3>
        <select
          aria-label="Select egg"
          value={current.url}
          onChange={(e) => setSelected(e.target.value)}
          className="max-w-full rounded-lg border border-white/10 bg-[#161927] px-3 py-2 text-sm text-white"
        >
          {eggs.map(({ egg, url }) => <option key={url} value={url}>{egg.name}</option>)}
        </select>
        <div className="flex flex-wrap gap-1 rounded-xl bg-black/40 p-1 sm:ml-auto" role="group" aria-label="Install method">
          {options.map(({ label }) => (
            <button
              key={label}
              type="button"
              aria-pressed={label === active.label}
              onClick={() => setMode(label)}
              className="rounded-lg px-3 py-2 text-xs font-semibold text-[#c3b5fc] hover:text-white aria-pressed:bg-violet-700 aria-pressed:text-white"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <CodeBlock code={active.code} />
      <p className="mt-3 text-xs text-[#9aa0b4]">
        {active.label === "Docker" ? "Pull the first listed image. Import the egg JSON separately."
          : active.label === "curl" ? "Download the JSON to the current directory, then import it in your panel."
          : "Paste this URL into a panel that supports importing eggs by URL."}
      </p>
    </div>
  );
}
