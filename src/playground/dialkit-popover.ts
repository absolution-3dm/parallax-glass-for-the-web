import { useLayoutEffect, useRef, useState } from "react";

const menus = ".dialkit-select-dropdown, .dialkit-preset-dropdown, .dialkit-color-popover, .dialkit-image-popover, .dialkit-shortcuts-dropdown";
const gap = 8;

/** Dial Kit owns the top-layer controls, including their focus and keyboard handling. */
export function useDialKitPopover(panel: HTMLElement | null) {
  const [popover, setPopover] = useState<HTMLElement | null>(null);
  const active = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const toggle = (event: Event) => {
      const node = event.target;
      if (!(node instanceof HTMLElement) || !node.matches(menus)) return;
      if (!node.matches(":popover-open")) {
        if (active.current === node) {
          active.current = null;
          setPopover(null);
        }
        return;
      }
      if (active.current && active.current !== node) active.current.dataset.customizerPopupStale = "";
      delete node.dataset.customizerPopupStale;
      node.setAttribute("data-ios-pointer-attraction-disabled", "");
      active.current = node;
      setPopover(node);
    };
    document.addEventListener("toggle", toggle, true);
    return () => document.removeEventListener("toggle", toggle, true);
  }, []);

  useLayoutEffect(() => {
    if (!panel || !popover) return;
    // Select and version menus already use Dial Kit's vertical placement.
    const image = popover.matches(".dialkit-image-popover");
    if (!image && !popover.matches(".dialkit-color-popover")) return;
    const selector = image ? ".dialkit-image-control" : ".dialkit-color-swatch";
    const trigger = panel.querySelector<HTMLElement>(`${selector}[aria-expanded="true"]`);
    if (!trigger) return;
    const naturalMax = image ? 560 : 480;
    const set = (node: HTMLElement, name: string, value: string) => {
      if (node.style.getPropertyValue(name) !== value) node.style.setProperty(name, value);
    };
    let frame = 0;
    const update = () => {
      frame = 0;
      if (!popover.isConnected || !popover.matches(":popover-open")) return;
      const visual = window.visualViewport;
      const x = visual?.offsetLeft ?? 0, y = visual?.offsetTop ?? 0;
      const width = visual?.width ?? window.innerWidth, height = visual?.height ?? window.innerHeight;
      const rect = trigger.getBoundingClientRect();
      const below = y + height - rect.bottom - gap * 2;
      const above = rect.top - y - gap * 2;
      const flip = below < Math.min(naturalMax, popover.scrollHeight) && above > below;
      const maxHeight = Math.max(0, Math.min(naturalMax, flip ? above : below));
      const left = Math.max(x + gap, Math.min(rect.left, x + width - gap - popover.offsetWidth));
      const bottom = window.innerHeight - rect.top + gap;
      set(popover, "--customizer-popup-left", `${left}px`);
      set(popover, "--customizer-popup-top", flip ? "auto" : `${rect.bottom + gap}px`);
      set(popover, "--customizer-popup-bottom", flip ? `${bottom}px` : "auto");
      set(popover, "--customizer-popup-max-height", `${maxHeight}px`);
      popover.dataset.customizerPopupPositioned = "";
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    const resize = new ResizeObserver(schedule);
    for (const node of [panel, trigger, popover]) resize.observe(node);
    const changes = new MutationObserver(schedule);
    changes.observe(popover, { attributes: true, attributeFilter: ["style"] });
    changes.observe(panel, { attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    window.visualViewport?.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      changes.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.visualViewport?.removeEventListener("resize", schedule);
      delete popover.dataset.customizerPopupPositioned;
      for (const name of ["left", "top", "bottom", "max-height"]) popover.style.removeProperty(`--customizer-popup-${name}`);
    };
  }, [panel, popover]);

  useLayoutEffect(() => {
    if (!popover?.parentElement) return;
    const removed = new MutationObserver(() => {
      if (!popover.isConnected && active.current === popover) {
        active.current = null;
        setPopover(null);
      }
    });
    removed.observe(popover.parentElement, { childList: true });
    return () => removed.disconnect();
  }, [popover]);

  return popover;
}
