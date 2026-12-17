import { useLayoutEffect, useRef, useState } from "react";

export function useClipboard(text: string | (() => string)) {
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const copied = copiedText !== null && (typeof text === "function" || copiedText === text);
  const timerRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const copy = async () => {
    try {
      const value = typeof text === "function" ? text() : text;
      await navigator.clipboard.writeText(value);
      setCopiedText(value);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => setCopiedText(null), 1600);
      return true;
    } catch {
      setCopiedText(null);
      return false;
    }
  };

  return { copied, copy };
}
