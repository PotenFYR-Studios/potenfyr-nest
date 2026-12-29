import { useCopy } from "../lib/useCopy";
import { Check, Copy } from "lucide-react";

export function CodeBlock({
  code,
  label,
  filename,
}: {
  code: string;
  /** Optional mono chip shown above the code (e.g. language or origin). */
  label?: string;
  /** Optional filename shown in the label row (right side). */
  filename?: string;
}) {
  const { copiedKey, copyText } = useCopy();
  const copied = copiedKey === code;

  return (
    <div className="relative overflow-hidden rounded-xl border border-[rgba(139,92,246,0.16)] bg-[#151828] shadow-[0_1px_2px_rgba(0,0,0,0.5),0_8px_28px_rgba(0,0,0,0.4)]">
      {(label || filename) && (
        <div className="flex items-center gap-3 pr-28 border-b border-white/[0.06] pl-4 py-3">
          {label && (
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6a7089]">{label}</span>
          )}
          {filename && (
            <span className="truncate font-mono text-[11px] text-[#9aa0b4]">{filename}</span>
          )}
        </div>
      )}
      <pre style={label || filename ? undefined : { marginRight: "6.5rem" }} className="overflow-x-auto p-4 font-mono text-[13px] leading-[1.65] text-[#dfe2ef]">
        <code>{code}</code>
      </pre>
      <button
        type="button"
        onClick={() => copyText(code)}
        aria-live="polite"
        className={`absolute top-2.5 right-2.5 flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
          copied
            ? "border-[rgba(16,185,129,0.4)] bg-[rgba(16,185,129,0.1)] text-[#34d399] opacity-100"
            : "border-white/[0.08] bg-white/5 text-[#9aa0b4] hover:border-[rgba(139,92,246,0.5)] hover:text-white"
        }`}
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? "Copied!" : "Copy"}
      </button>
    </div>
  );
}
