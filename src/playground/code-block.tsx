"use client";

import { useRef, type ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Copy01Icon, Tick01Icon } from "@hugeicons/core-free-icons";
import { highlightCode } from "./highlight-code";
import { useClipboard } from "./use-clipboard";

export function CodeBlock({
  label,
  code,
  language = "tsx",
  headerControl,
  headerEnd,
  copyLabel = "Copy",
  showMeta = language !== "bash",
}: {
  label: string;
  code: string;
  language?: "bash" | "tsx";
  headerControl?: ReactNode;
  headerEnd?: ReactNode;
  copyLabel?: string;
  showMeta?: boolean;
}) {
  const { copied, copy } = useClipboard(code);
  const source = useRef<HTMLPreElement>(null);

  async function copyCode() {
    const block = source.current;
    if (!await copy() && block && block === source.current) {
      // Leave the full snippet selected for manual copy if the browser denies clipboard access.
      window.getSelection()?.selectAllChildren(block);
    }
  }

  return (
    <div className="code-block">
      <div className="code-block__header">
        <div className="code-block__meta">
          {showMeta && <span className="code-block__label">{label}</span>}
          {headerControl}
          {showMeta && <span className="code-block__language">{language}</span>}
        </div>
        <button
          type="button"
          className={`code-block__copy${copied ? " is-copied" : ""}`}
          onClick={copyCode}
          aria-label={copied ? "Copied" : `Copy ${label}`}
        >
          <HugeiconsIcon
            icon={copied ? Tick01Icon : Copy01Icon}
            size={14}
            color="currentColor"
            strokeWidth={1.75}
            aria-hidden
          />
          <span aria-live="polite">{copied ? "Copied" : copyLabel}</span>
        </button>
        {headerEnd}
      </div>
      <pre ref={source} key={code}>
        <code
          dangerouslySetInnerHTML={{ __html: highlightCode(code, language) }}
        />
      </pre>
    </div>
  );
}
