import { useLayoutEffect, useRef, type PointerEvent } from "react";

// Keep the DOM as the single source of geometry. A CSS anchor chooses the
// starting position, including on mobile. Clamp only the user displacement.
export function useCustomizerDrag<T extends HTMLElement>(handle?: string) {
  const ref = useRef<T>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const position = useRef({ x: 0, y: 0 });
  const limits = useRef({ left: 0, top: 0, right: 0, bottom: 0 });

  function move(x: number, y: number) {
    const node = ref.current;
    if (!node) return;
    const { left, right, top, bottom } = limits.current;
    const next = position.current;
    next.x = Math.max(left, Math.min(right, x));
    next.y = Math.max(top, Math.min(bottom, y));
    // Opposite margins move either CSS anchor without isolating the fill.
    if (handle) node.style.margin = `${next.y}px ${-next.x}px ${-next.y}px ${next.x}px`;
    else {
      // A transformed preview would isolate the CSS shadow from its image.
      node.style.left = `${next.x}px`;
      node.style.top = `${next.y}px`;
    }
  }

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const parent = node.parentElement!;
    const measure = () => {
      const rect = node.getBoundingClientRect();
      const { x, y } = position.current;
      const viewport = handle ? { left: 8, top: 8, right: innerWidth - 8, bottom: innerHeight - 8 }
        : parent.getBoundingClientRect();
      limits.current = {
        left: viewport.left - rect.left + x, right: viewport.right - rect.right + x,
        top: viewport.top - rect.top + y, bottom: viewport.bottom - rect.bottom + y,
      };
      move(x, y);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    if (!handle) observer.observe(parent);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [handle]);

  return {
    ref,
    onPointerDown(event: PointerEvent<T>) {
      if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
      if (handle ? !event.target.closest(handle) : matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      event.preventDefault();
      const { x, y } = position.current;
      drag.current = { id: event.pointerId, x: event.clientX - x, y: event.clientY - y };
      event.currentTarget.dataset.dragging = "";
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove(event: PointerEvent<T>) {
      const start = drag.current;
      if (start?.id === event.pointerId) move(event.clientX - start.x, event.clientY - start.y);
    },
    onLostPointerCapture(event: PointerEvent<T>) {
      if (drag.current?.id !== event.pointerId) return;
      drag.current = null;
      delete event.currentTarget.dataset.dragging;
    },
  };
}
