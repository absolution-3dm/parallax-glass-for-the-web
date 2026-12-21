"use client";

import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { DialRoot } from "dialkit";
import { GlassMaterial } from "../../registry/liquid-glass/glass-root";
import { GlassShellBackdrop } from "../../registry/liquid-glass/compositions/glass-shell-backdrop";
import { useCustomizerDrag } from "./customizer-drag";
import { DialKitControls } from "./dialkit-controls";
import { useDialKitPopover } from "./dialkit-popover";
import { panelSettings, popupSettings, popupSurface } from "./popup-glass";

export function DialKitPanel({ cssOnly, fallback, automatic }: { cssOnly: boolean; fallback: boolean; automatic: boolean }) {
  const drag = useCustomizerDrag<HTMLElement>(".dialkit-panel-header > .dialkit-folder-header-top");
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const popup = useDialKitPopover(panel);

  // DialRoot mounts its inline controls after it subscribes to the store.
  // Observe this instance only. Its scrollport stays inside the glass.
  useLayoutEffect(() => {
    const host = drag.ref.current!;
    let current: HTMLElement | null = null;
    const sync = () => {
      if (current && host.contains(current)) return;
      current = host.querySelector<HTMLElement>(".dialkit-panel-inner");
      setPanel(current);
    };
    const observer = new MutationObserver(sync);
    observer.observe(host, { childList: true, subtree: true });
    sync();
    return () => observer.disconnect();
  }, [drag.ref]);

  // Menus are siblings of the panel in DialRoot. Leave the library's
  // color canvas and native top-layer controls outside the scrollport.
  const shell = panel?.closest<HTMLElement>(".dialkit-panel-wrapper");
  useLayoutEffect(() => {
    if (!shell) return;
    // The title alone moves the panel. Hovering a button must not move
    // the glass or its popup anchor underneath the pointer.
    shell.setAttribute("data-ios-pointer-attraction-disabled", "");
    return () => shell.removeAttribute("data-ios-pointer-attraction-disabled");
  }, [shell]);

  return (
    <aside {...drag} aria-label="Glass controls" className="customizer-panel" data-css-only={cssOnly || undefined}>
      <DialRoot mode="inline" versions="menu" theme="dark" defaultOpen productionEnabled />
      {shell && createPortal(
        <GlassMaterial settings={panelSettings} blendWithBackdrop={cssOnly}>
          <GlassShellBackdrop material={popupSurface.material} />
        </GlassMaterial>, shell,
      )}
      <GlassMaterial settings={popupSettings}>
        {panel && <DialKitControls panel={panel} fallback={fallback} automatic={automatic} popup={popup} />}
        {popup && createPortal(<GlassShellBackdrop material={popupSurface.material} />, popup)}
      </GlassMaterial>
    </aside>
  );
}
