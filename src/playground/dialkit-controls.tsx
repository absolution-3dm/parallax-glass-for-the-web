import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import { GlassShellBackdrop } from "../../registry/liquid-glass/compositions/glass-shell-backdrop";
import { studioSections } from "../customizer-params";
import { popupSettings, popupSurface } from "./popup-glass";

const webglOnly = new Set([
  "refThickness", "refDistance", "refFactor", "refSplay", "refDispersion", "blurEdge",
  "extraBrightness", "reflectionStrength", "reflectionWidth", "reflectionReach",
]);

const sections: Record<string, string> = {
  Surface: "Choose light or dark glass, adjust the corners and fill, and set how the glass responds to your pointer.",
  Background: "Choose a wallpaper, upload an image or browse Pexels to see how the glass looks over different scenes.",
  Lens: "The lens bends and blurs the scene behind the glass. The bevel controls where the bending starts. Tint adds color across the surface.",
  Reflections: "The rim reflects nearby colors. Adjust how strong the reflections are and how far they reach into the glass. Requires WebGL.",
  Highlights: "Directional light creates bright arcs along the rim. Rotate the light to move the arcs. Focus keeps them bright farther inward.",
  "Edge glow": "A soft glow follows the entire rim. Increase Width to spread it inward or Focus to keep it bright as it spreads.",
  "Dark edge": "A dark outline helps the glass stand out on bright backgrounds. Coverage sets how much of the rim it follows. Fade softens the ends of each arc.",
  Shadow: "The shadow gives the glass a sense of height. Spread controls how far it fades outward. Positive X moves it right and positive Y moves it up.",
  Color: "Material fill controls how much of the preset color shows through. Saturation adjusts the intensity of the colors behind the glass.",
  Settings: "Restore the site or studio lens settings, or open View JSX to copy the component and download the TSX or JSON file.",
};

const hints: Record<string, string> = {
  fallback: "Use CSS glass even when WebGL is available. The browser keeps your lighting and shadow settings, but skips refraction and reflections.",
  cssBlur: "Overrides the CSS blur in screen pixels. Adjust Background blur to sync both modes again.",
  refThickness: "How far the bevel extends inward. It limits the width of the lit rim and the region that bends the background.",
  refDistance: "Moves the backdrop farther behind the glass. Larger distances shift the image more near the rim.",
  refFactor: "Controls how strongly light bends as it enters the glass. At 1 the background stays straight.",
  refSplay: "Spreads refracted rays along the edge, especially around corners.",
  refDispersion: "Separates red and blue rays along high-contrast edges. Set to zero for a clear, colorless bend.",
  blurRadius: "Radius of the blur kernel in backing pixels. CSS converts it to a blur amount for the current display.",
  shellBlur: "Softens the finished glass without softening the label. CSS approximates this with extra backdrop blur.",
  blurEdge: "Keep the background blurred through the bevel. Turn off to leave a sharper refracted edge.",
  extraBrightness: "Lifts midtones in reflected light without brightening the glass center.",
  reflectionReach: "How far outside the glass to look for reflections. A larger distance picks up more distant colors.",
  glareAngle: "Rotates the light around the glass. At 0° the main highlight is at the top.",
  glareConvergence: "Concentrates the highlight on edges facing the light. Lower values spread it around the corners.",
  glareOppositeFactor: "Adjusts the secondary highlight opposite the main light source.",
  darkEdgeLighting: "Balances shadow placement along the outline against the direction each edge faces.",
};

const labels = new Map<string, string>([
  ["Surface/Fallback only", "fallback"], ["Surface/Fallback blur (px)", "cssBlur"], ["Lens/Blur at rim", "blurEdge"],
]);
for (const { label: section, sliders } of studioSections) {
  for (const [key, label] of sliders) {
    if (hints[key] || webglOnly.has(key)) labels.set(`${section}/${label}`, key);
  }
}

type Row = { key: string; label: string; control: HTMLElement; wrapper: HTMLElement };
type Tip = { row: Row; anchor: HTMLButtonElement };
type Props = {
  panel: HTMLElement;
  fallback: boolean;
  automatic: boolean;
  popup: HTMLElement | null;
  onTip: (node: HTMLElement | null) => void;
};

export function DialKitControls({ panel, fallback, automatic, popup, onTip }: Props) {
  const [rows, setRows] = useState<Row[]>([]);
  const [tip, setTip] = useState<Tip | null>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const id = useId();
  const timer = useRef<number>(0);
  const cancel = () => clearTimeout(timer.current);
  const deferClose = () => {
    cancel();
    timer.current = window.setTimeout(() => setTip(null), 140);
  };

  // Dial Kit mounts controls lazily and has no disabled or help slots.
  // Keep the actual slider inert and the separate info button accessible.
  useLayoutEffect(() => {
    const sync = () => {
      const next: Row[] = [];
      panel.querySelectorAll<HTMLElement>(".dialkit-folder:not(.dialkit-folder-root)").forEach(folder => {
        const header = folder.querySelector<HTMLElement>(":scope > .dialkit-folder-header");
        const title = header?.querySelector<HTMLElement>(".dialkit-folder-header-top");
        const section = title?.getAttribute("aria-label");
        if (!header || !title || !section || !sections[section]) return;
        next.push({ key: section, label: section, control: title, wrapper: header });
        folder.querySelectorAll<HTMLElement>(".dialkit-slider, .dialkit-segmented").forEach(control => {
          const wrapper = control.parentElement!;
          const label = (control.getAttribute("aria-label") ??
            wrapper.querySelector(".dialkit-labeled-control-label")?.textContent ?? "").replace(/\s+/g, " ");
          const key = labels.get(`${section}/${label}`);
          if (key) next.push({ key, label, control, wrapper });
        });
      });
      setRows(prev => prev.length === next.length && prev.every((r, i) =>
        r.control === next[i].control && r.key === next[i].key) ? prev : next);
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(panel, { childList: true, subtree: true });
    return () => { observer.disconnect(); cancel(); };
  }, [panel]);

  // Keep help buttons outside the folder toggle and potentially inert slider.
  // Track the label width even when the font changes.
  useLayoutEffect(() => {
    const observer = new ResizeObserver(entries => {
      for (const { target } of entries) {
        const wrapper = target.closest<HTMLElement>(".dialkit-slider-wrapper, .dialkit-folder-header");
        if (wrapper && target instanceof HTMLElement) {
          wrapper.style.setProperty("--label-end", `${target.offsetLeft + target.offsetWidth}px`);
        }
      }
    });
    for (const { control } of rows) {
      const label = control.querySelector(".dialkit-slider-label, .dialkit-folder-title");
      if (label) observer.observe(label);
    }
    return () => observer.disconnect();
  }, [rows]);

  function reason(key: string) {
    if (automatic && key === "fallback") return "CSS is active because WebGL glass is unavailable.";
    if (fallback && webglOnly.has(key)) return "Requires WebGL. Switch back to use your current value.";
    if (!fallback && key === "cssBlur") return "Available in CSS fallback.";
    return "";
  }

  useLayoutEffect(() => {
    for (const row of rows) {
      if (sections[row.key]) continue;
      const disabled = !!reason(row.key);
      row.control.inert = disabled;
      row.control.setAttribute("aria-disabled", String(disabled));
      row.wrapper.toggleAttribute("data-glass-disabled", disabled);
      row.wrapper.toggleAttribute("data-auto-fallback", automatic && row.key === "fallback");
    }
    return () => {
      for (const { key, control, wrapper } of rows) {
        if (sections[key]) continue;
        control.inert = false;
        control.removeAttribute("aria-disabled");
        wrapper.removeAttribute("data-glass-disabled");
        wrapper.removeAttribute("data-auto-fallback");
      }
    };
  }, [rows, fallback, automatic]);

  useLayoutEffect(() => {
    const node = tooltip.current;
    if (!tip || !node) return;
    const close = () => setTip(null);
    if (popup || !tip.anchor.isConnected) return close();
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !node.contains(e.target) && !tip.anchor.contains(e.target)) close();
    };
    if (node.showPopover && !node.matches(":popover-open")) node.showPopover();
    const rect = tip.row.wrapper.getBoundingClientRect();
    // Focusing a button can queue a scroll event before the popover opens.
    const onScroll = () => {
      const current = tip.row.wrapper.getBoundingClientRect();
      if (current.top !== rect.top || current.left !== rect.left) close();
    };
    const left = Math.max(8, Math.min(rect.right - node.offsetWidth, window.innerWidth - node.offsetWidth - 8));
    const above = rect.top - node.offsetHeight - 8;
    node.style.left = `${left}px`;
    node.style.top = `${above >= 8 ? above : Math.min(rect.bottom + 8, window.innerHeight - node.offsetHeight - 8)}px`;
    onTip(node);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      onTip(null);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [tip, popup, onTip, rows, automatic, fallback]);

  return <>
    {rows.map(row => {
      if (!sections[row.key] && !hints[row.key]) return null;
      const open = (anchor: HTMLButtonElement) => {
        cancel();
        if (!popup && tip?.anchor !== anchor) setTip({ row, anchor });
      };
      return createPortal(
        <button type="button" className="customizer-info" aria-label={`About ${row.label}`}
          aria-describedby={tip?.row.key === row.key ? id : undefined}
          onPointerEnter={e => { if (e.pointerType !== "touch") open(e.currentTarget); }}
          onPointerLeave={deferClose} onFocus={e => open(e.currentTarget)}
          onBlur={deferClose} onClick={e => { e.stopPropagation(); open(e.currentTarget); }}>
          <Info size={14} aria-hidden />
        </button>, row.wrapper, row.key);
    })}
    {tip && createPortal(
      <div ref={tooltip} popover="manual" id={id} role="tooltip" className="customizer-tip"
        onPointerEnter={cancel} onPointerLeave={deferClose}>
        <GlassShellBackdrop material={popupSurface.material} fallbackSettings={popupSettings} />
        <strong>{tip.row.label}</strong>
        {sections[tip.row.key] ?? hints[tip.row.key]}
        {reason(tip.row.key) && <small>{reason(tip.row.key)}</small>}
      </div>, document.body)}
  </>;
}
