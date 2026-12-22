import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it } from "vitest";
import registry from "../registry.json";
import { Button } from "../registry/liquid-glass/button";
import { IconButton } from "../registry/liquid-glass/icon-button";
import { Switch } from "../registry/liquid-glass/switch";
import { Slider } from "../registry/liquid-glass/slider";
import { sliderSpring } from "../registry/liquid-glass/thumb-motion";
import { SegmentedControl } from "../registry/liquid-glass/segmented-control";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../registry/liquid-glass/tab-bar";

describe("glass controls", () => {
  it("places glass inside a single native action or slotted link", () => {
    const link = render(h(Button, { asChild: true, size: "lg" }, h("a", { href: "#save" }, "Save")));
    expect(link).toMatch(/^<a [^>]*href="#save"/);
    expect(link).toContain('data-size="lg"');
    expect(link).toMatch(/^<a [^>]*data-ios-pointer-target=""/);
    expect(link).toContain("glass-surface__lens");
    expect(link).not.toMatch(/<button|<div/);
    expect(render(h(Button, { type: "submit" }, "Save"))).toContain('type="submit"');
    const icon = render(h(IconButton, { "aria-label": "Save", disabled: true, size: "sm" }, "+"));
    expect(icon).toContain('aria-label="Save"');
    expect(icon).toContain('data-size="icon-sm"');
    expect(icon).toContain('type="button"');
    expect(icon).toContain('disabled=""');
    expect(icon).not.toContain("data-ios-pointer-target");
  });

  it("keeps button motion independent of lighting and native drag targets", () => {
    const icon = render(h(IconButton, { "aria-label": "Save", pointerHighlight: false }, "+"));
    expect(icon).toContain('data-ios-pointer-target=""');
    expect(icon).toContain('data-glass-pointer="false"');
    for (const props of [
      { pointerAttraction: false }, { "aria-disabled": true }, { variant: "link" }, { draggable: true },
    ] as const) {
      const button = render(h(Button, props, "Save"));
      expect(button).not.toMatch(/data-ios-pointer-target|pointerattraction=/i);
    }
  });

  it("routes optical options to the lens and keeps them off native controls", () => {
    const glass = { renderer: "css", reflectionWidth: 6, pointerHighlight: false } as const;
    const controls = [
      h(Button, glass, "Save"),
      h(IconButton, { ...glass, "aria-label": "Save" }, "+"),
      h(Switch, glass),
      h(Slider, glass),
      h(SegmentedControl, { ...glass, items: [{ value: "a", label: "A" }] }),
      h(Tabs, { defaultValue: "a" }, h(TabsList, glass, h(TabsTrigger, { value: "a" }, "A"))),
    ];
    for (const element of controls) {
      const html = render(element);
      expect(html).toContain('data-glass-css=""');
      expect(html).toContain('data-glass-pointer="false"');
      expect(html).toContain('data-glass-reflection-width="6"');
      expect(html).not.toMatch(/ (renderer|pointerHighlight|reflectionWidth)=|class="glass-pointer-highlight/i);
    }
  });

  it("renders the initial switch state and forwards form attributes", () => {
    const html = render(h(Switch, { name: "notify", defaultChecked: true, materialMode: "light" }));
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('name="notify"');
    expect(html).toContain('data-glass-mode="light"');
    expect(html).toContain('aria-hidden="true" class="pg-switch-track"');
    expect(html).toMatch(/data-slot="switch-thumb"[^>]*><span[^>]*class="glass-surface pg-surface"/);
    expect(html).toContain("--glass-blur:3px");
  });

  it("names individual range thumbs and renders a lens for each", () => {
    const html = render(h(Slider, { defaultValue: [20, 65], thumbLabels: ["Low", "High"] }));
    expect(html.match(/role="slider"/g)).toHaveLength(2);
    expect(html.match(/class="glass-surface pg-surface"/g)).toHaveLength(2);
    expect(html.match(/--glass-blur:3px/g)).toHaveLength(2);
    for (const label of ["Low", "High"]) expect(html).toContain(`aria-label="${label}"`);
  });

  it("compresses on reversal and settles after the pointer stops", () => {
    const forward = sliderSpring(0, 0, 12, 0);
    const reverse = sliderSpring(forward.stretch, forward.momentum, -12, 1 / 30);
    expect(forward.stretch).toBeGreaterThan(0);
    expect(reverse.stretch).toBeLessThan(0);
    const rebound = sliderSpring(forward.stretch, forward.momentum, 0, .2);
    expect(rebound.stretch).toBeLessThan(0);
    const settled = sliderSpring(rebound.stretch, rebound.momentum, 0, 1);
    expect(Math.hypot(settled.stretch, settled.momentum)).toBeLessThan(.001);
  });

  it("keeps the same slider spring response across refresh rates", () => {
    const run = (rate: number) => {
      let state = sliderSpring(0, 0, 18, 0);
      for (let i = 0; i < rate / 6; i++) {
        state = sliderSpring(state.stretch, state.momentum, 0, 1 / rate);
      }
      return state;
    };
    expect(run(60).stretch).toBeCloseTo(run(120).stretch, 8);
    expect(run(30).momentum).toBeCloseTo(run(120).momentum, 8);
  });

  it("starts with one focusable segment and skips a disabled first item", () => {
    const items = [{ value: "a", label: "A", disabled: true }, { value: "b", label: "B" }, { value: "c", label: "C" }];
    for (const [props, expected] of [[{}, "B"], [{ defaultValue: "c" }, "C"], [{ value: "b" }, "B"]] as const) {
      const html = render(h(SegmentedControl, { ...props, items }));
      const buttons = html.match(/<button\b[^>]*>.*?<\/button>/g)!;
      expect(buttons[0]).toContain('disabled=""');
      const selected = buttons.filter(tag => tag.includes('aria-selected="true"'));
      expect(selected).toHaveLength(1);
      expect(selected[0]).toContain(`class="glass-segmented-label">${expected}</span>`);
      expect(selected[0].toLowerCase()).toContain('tabindex="0"');
    }
  });

  it("associates the active tab with its panel and shares a single surface", () => {
    const html = render(h(Tabs, { defaultValue: "one" },
      h(TabsList, { "aria-label": "View" },
        h(TabsTrigger, { value: "one" }, "One"), h(TabsTrigger, { value: "two" }, "Two")),
      h(TabsContent, { value: "one" }, "First panel"),
      h(TabsContent, { value: "two" }, "Second panel")));
    const id = html.match(/aria-controls="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`id="${id}"`);
    expect(html).toContain("First panel");
    expect(html).not.toContain("Second panel");
    expect(html.match(/class="glass-surface pg-surface"/g)).toHaveLength(1);
  });

  it.each(["button", "icon-button", "switch", "slider", "segmented-control", "tab-bar"])(
    "ships the %s entry with only its interactive dependency", name => {
      const item = registry.items.find(candidate => candidate.name === name)!;
      expect(item.dependencies).toEqual([name === "segmented-control" ? "motion" : "radix-ui"]);
      expect(item.files.map(file => file.target)).toContain(`components/liquid-glass/${name}.tsx`);
      expect(item.files.map(file => file.target)).toContain("components/liquid-glass/studio/LIQUID-GLASS-STUDIO-LICENSE.txt");
    },
  );
});
