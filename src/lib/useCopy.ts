import { useEffect, useRef, useState } from "react";

export function useCopy() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copyText(text: string, key = text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setCopiedKey(null);
      window.alert("Could not copy. Allow clipboard access and try again.");
      return;
    }
    clearTimeout(timer.current);
    setCopiedKey(key);
    timer.current = setTimeout(() => setCopiedKey(null), 1800);
  }

  return { copiedKey, copyText };
}
