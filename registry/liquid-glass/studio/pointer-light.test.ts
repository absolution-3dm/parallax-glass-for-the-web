import { afterEach, describe, expect, it, vi } from "vitest";
import { HOVER_POWER, watchPointerLight } from "./pointer-light";

class Shell {
  constructor(readonly parent?: Shell) {}
  closest() { return this; }
  matches() { return false; }
  contains(node: Shell) { return node === this || node.parent === this; }
}

function setup(reduced = false) {
  const win = new EventTarget();
  const nav = new Shell(), button = new Shell();
  const active = [nav, button];
  const underPointer = vi.fn(() => nav);
  const repaint = vi.fn();
  const controller = new AbortController();
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", { elementFromPoint: underPointer });
  vi.stubGlobal("Node", Shell);
  vi.stubGlobal("Element", Shell);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: !query.includes("reduced-motion") || reduced }));
  const rects = new Float32Array([10, 12, 160, 48, 188, 12, 48, 48, 14, 16, 72, 40]);
  const light = watchPointerLight(active as unknown as HTMLElement[], rects, repaint, controller.signal);
  function send(type: string, props: Partial<PointerEvent> = {}, target = nav) {
    const event = Object.assign(new Event(type), {
      pointerId: 1, isPrimary: true, button: 0, pointerType: "mouse", clientX: 46, clientY: 28, ...props,
    });
    Object.defineProperty(event, "target", { value: target });
    win.dispatchEvent(event);
  }
  function sample(ms: number) {
    now += ms;
    return light.sample({ left: 2, top: 4 });
  }
  return { light, send, sample, repaint, active, nav, button, underPointer, controller };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("WebGL pointer light", () => {
  it("tracks the pointer in canvas coordinates and stops requesting paints at rest", () => {
    const { send, sample, light, repaint } = setup();
    send("pointermove");
    sample(180);
    expect(light).toMatchObject({ x: 44, y: 24, mask: 1, power: HOVER_POWER });
    repaint.mockClear();
    expect(sample(40)).toBe(false);
    expect(repaint).not.toHaveBeenCalled();
    send("pointerdown");
    sample(80);
    expect(light).toMatchObject({ power: 1, spread: 0.5 });
    sample(80);
    expect(light.spread).toBe(1);
    send("pointerup");
    send("lostpointercapture");
    sample(180);
    expect(light.power).toBe(HOVER_POWER);
    send("pointerout");
    sample(180);
    expect(light).toMatchObject({ mask: 0, power: 0 });
  });

  it("lights the decorative lens when its native control receives pointer events", () => {
    const { send, sample, light, button } = setup();
    const control = Object.assign(new Shell(), {
      matches: (selector: string) => selector === "[data-glass-control]",
      querySelector: () => button,
    });
    send("pointerover", { clientX: 201 }, control);
    sample(180);
    expect(light).toMatchObject({ mask: 2, power: HOVER_POWER });
    send("pointerout", {}, control);
    sample(180);
    expect(light.power).toBe(0);
  });

  it("shares a captured touch with the moving chip and ignores secondary contacts", () => {
    const { send, sample, light, active, nav } = setup();
    send("pointerover", { pointerType: "touch" });
    expect(sample(10)).toBe(false);
    send("pointerdown", { pointerType: "touch" });
    sample(16);
    active.push(new Shell(nav));
    send("pointermove", { pointerType: "touch", clientX: 250 });
    send("pointermove", { pointerType: "touch", pointerId: 2, clientX: 0 });
    send("pointerup", { pointerType: "touch", pointerId: 2 });
    sample(100);
    expect(light).toMatchObject({ x: 170, mask: 5, power: 1 });
    active.pop();
    sample(16);
    expect(light.mask).toBe(1);
    send("pointercancel", { pointerType: "touch" });
    sample(180);
    expect(light.power).toBe(0);
  });

  it("shows a tap shorter than a frame without propagation under reduced motion", () => {
    const { send, sample, light } = setup(true);
    send("pointerdown", { pointerType: "touch" });
    send("pointerup", { pointerType: "touch" });
    sample(16);
    expect(light.power).toBeGreaterThan(0);
    expect(light.spread).toBe(1);
    sample(180);
    expect(light.power).toBe(0);
  });

  it("does not transfer a press to another shell or retain it after removal", () => {
    const { send, sample, light, button, underPointer, active, controller } = setup();
    send("pointerdown");
    sample(90);
    underPointer.mockReturnValue(button);
    send("pointerup", { clientX: 204 });
    sample(16);
    expect(light.mask).toBe(2);
    expect(light.power).toBeLessThan(HOVER_POWER);
    active.pop();
    sample(16);
    expect(light.power).toBe(0);
    controller.abort();
    send("pointerdown");
    expect(sample(80)).toBe(false);
  });

  it.each(["lostpointercapture", "blur"])("releases on %s even without pointerup", (type) => {
    const { send, sample, light } = setup();
    send("pointerdown");
    sample(100);
    send(type);
    sample(180);
    expect(light.power).toBe(0);
    expect(sample(16)).toBe(false);
  });
});
