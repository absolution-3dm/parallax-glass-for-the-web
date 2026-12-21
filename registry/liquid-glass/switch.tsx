"use client";

import { useRef, type ComponentProps, type PointerEvent } from "react";
import { Switch as Primitive } from "radix-ui";
import { ControlSurface, splitControlProps, thumbMaterial, type GlassControlProps } from "./control-surface";
import { rubberBand, useThumbMotion } from "./thumb-motion";

export type GlassSwitchProps = Omit<ComponentProps<typeof Primitive.Root>, "asChild" | "children"> &
  GlassControlProps & { size?: "sm" | "default" };

const minimumLift = 140;

export function GlassSwitch({
  className = "", size = "default", ...rest
}: GlassSwitchProps) {
  const { glass, props } = splitControlProps(rest);
  const motion = useThumbMotion(props.disabled);
  const drag = useRef({ start: 0, direction: 1, travel: 0, origin: 0, moved: false });
  const suppressClick = useRef(false);

  function start(event: PointerEvent<HTMLButtonElement>) {
    props.onPointerDown?.(event);
    if (event.defaultPrevented || !event.isPrimary || event.button !== 0 || props.disabled) return;
    const root = event.currentTarget;
    const thumb = root.querySelector<HTMLElement>(".pg-switch-thumb")!;
    const travel = Math.max(0, root.clientWidth - thumb.offsetWidth - 4);
    drag.current = {
      start: event.clientX, direction: getComputedStyle(root).direction === "rtl" ? -1 : 1,
      travel, origin: root.dataset.state === "checked" ? travel : 0, moved: false,
    };
    suppressClick.current = false;
    root.setPointerCapture(event.pointerId);
    motion.press(root, event.pointerId, event.clientX);
  }

  function slide(event: PointerEvent<HTMLButtonElement>) {
    props.onPointerMove?.(event);
    if (!motion.owns(event) || event.defaultPrevented) return;
    const grip = drag.current;
    const delta = (event.clientX - grip.start) * grip.direction;
    if (!grip.moved && Math.abs(delta) <= 3) return;
    grip.moved = true;
    const position = grip.origin + delta;
    const edge = Math.max(0, Math.min(grip.travel, position));
    const offset = edge + rubberBand(position - edge, 7);
    const root = event.currentTarget;
    const preview = position >= grip.travel / 2 ? "on" : "off";
    const previous = root.dataset.pgPreview ?? (grip.origin ? "on" : "off");
    if (preview !== previous) root.dataset.pgSwing = preview;
    root.dataset.pgPreview = preview;
    root.style.setProperty("--pg-drag", offset + "px");
  }

  function finish(event: PointerEvent<HTMLButtonElement>, cancel = false) {
    if (!motion.owns(event)) return;
    const root = event.currentTarget;
    const change = (root.dataset.pgPreview === "on") !== (root.dataset.state === "checked");
    root.style.removeProperty("--pg-drag");
    delete root.dataset.pgPreview;
    // Some touch drags never produce a click. Commit once through Radix so
    // controlled values, form events and the caller's onClick stay in sync.
    suppressClick.current = drag.current.moved || cancel;
    if (drag.current.moved && change && !cancel && !props.disabled) root.click();
    if (cancel) motion.reset();
    else motion.release(minimumLift);
  }

  return (
    <Primitive.Root
      data-slot="switch"
      data-size={size}
      data-mode={glass.materialMode}
      className={`pg-switch ${className}`.trim()}
      {...props}
      onPointerDown={start}
      onPointerMove={slide}
      onPointerUp={event => { props.onPointerUp?.(event); finish(event, event.defaultPrevented); }}
      onPointerCancel={event => { props.onPointerCancel?.(event); finish(event, true); }}
      onLostPointerCapture={event => { props.onLostPointerCapture?.(event); finish(event, true); }}
      onClick={event => {
        if (event.detail && suppressClick.current) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        props.onClick?.(event);
        if (!event.detail && !event.defaultPrevented && !event.currentTarget.hasAttribute("data-pg-lifted")) {
          motion.press(event.currentTarget, -1, 0);
          motion.release(minimumLift);
        }
      }}
    >
      <span aria-hidden="true" className="pg-switch-track" />
      <Primitive.Thumb data-slot="switch-thumb" data-glass-control="" className="pg-switch-thumb">
        <ControlSurface {...glass} material={glass.material ?? thumbMaterial} />
      </Primitive.Thumb>
    </Primitive.Root>
  );
}

export { GlassSwitch as Switch };
