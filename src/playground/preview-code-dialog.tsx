"use client";

import { useLayoutEffect, useRef } from "react";
import { CodeXml, Download, X } from "lucide-react";
import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { downloadPreview, previewCode, type PreviewSettings } from "../customizer-params";
import { CodeBlock } from "./code-block";
import { popupSurface } from "./popup-glass";

export function PreviewCodeDialog({ preview, onClose }: { preview: PreviewSettings; onClose: () => void }) {
  const code = previewCode(preview);
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);

  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);

  // Keep the dialog and keyboard focus until the panel settles.
  async function dismiss() {
    const node = dialog.current;
    if (!node?.open || node.classList.contains("is-closing")) return;
    node.classList.add("is-closing");
    const transitions = node.querySelector(".glass-surface")?.getAnimations() ?? [];
    await Promise.allSettled(transitions.map(animation => animation.finished));
    node.close();
  }

  return (
    <dialog
      ref={dialog}
      className="customizer-code"
      aria-label="Preview JSX"
      onClose={onClose}
      onPointerDown={event => { pressedOutside.current = event.target === event.currentTarget; }}
      onClick={event => {
        if (pressedOutside.current && event.target === event.currentTarget) void dismiss();
      }}
    >
      <LiquidGlass {...popupSurface} width="100%" height="auto" pointerAttraction={false}>
        <CodeBlock
          label="JSX"
          showMeta={false}
          code={code}
          headerControl={
            <>
              <CodeXml size={18} aria-hidden />
              <span>GlassPreview.tsx</span>
            </>
          }
          headerEnd={
            <>
              <button type="button" className="customizer-code__download" aria-label="Download GlassPreview.tsx"
                title="Download GlassPreview.tsx" onClick={() => downloadPreview("GlassPreview.tsx", code)}>
                <Download size={15} aria-hidden /> TSX
              </button>
              <button type="button" className="customizer-code__download" aria-label="Download settings JSON"
                title="Download glass-studio.json" onClick={() => downloadPreview("glass-studio.json", JSON.stringify(preview.settings, null, 2))}>
                <Download size={15} aria-hidden /> JSON
              </button>
              <button type="button" className="customizer-code__close" aria-label="Close" onClick={dismiss}>
                <X size={18} aria-hidden />
              </button>
            </>
          }
        />
      </LiquidGlass>
    </dialog>
  );
}
