"use client";

import { useRef, useState } from "react";
import {
  Bookmark, Check, CircleDot, Columns3, GalleryHorizontal, GripHorizontal, Heart, Home, Layers,
  Menu, Moon, MousePointer2, PanelBottom, Plus, Search, SlidersHorizontal, SquareMousePointer,
  Star, Sun, ToggleRight,
} from "lucide-react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon, Menu01Icon } from "@hugeicons/core-free-icons";
import { Button } from "../../registry/liquid-glass/button";
import { IconButton } from "../../registry/liquid-glass/icon-button";
import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { SegmentedControl } from "../../registry/liquid-glass/segmented-control";
import { Slider } from "../../registry/liquid-glass/slider";
import { Switch } from "../../registry/liquid-glass/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../registry/liquid-glass/tab-bar";
import { GlassIconPill } from "../../registry/liquid-glass/compositions/glass-icon-pill";
import { LiquidGlassCapsule } from "../../registry/liquid-glass/compositions/liquid-glass-capsule";
import { MorphMenuHoverFill, useMorphMenuHover } from "../../registry/liquid-glass/compositions/morph-menu-hover";
import { MorphMenu } from "../../registry/liquid-glass/compositions/morph-menu";
import { topNavigationItems } from "../playground/data";
import { Link } from "../playground/router";
import { popupSurface } from "../playground/popup-glass";

function ButtonPreview() {
  const [saved, setSaved] = useState(false);
  const Icon = saved ? Check : Plus;
  return (
    <Button size="lg" aria-pressed={saved} onClick={() => setSaved(!saved)}>
      <Icon aria-hidden />{saved ? "Saved" : "Save palette"}
    </Button>
  );
}

function SwitchPreview() {
  const [enabled, setEnabled] = useState(true);
  return (
    <label className="demo-setting">
      Notifications
      <Switch checked={enabled} onCheckedChange={setEnabled} />
    </label>
  );
}

function SliderPreview() {
  const [brightness, setBrightness] = useState(65);
  return (
    <div className="demo-setting demo-slider">
      <Sun size={20} aria-hidden />
      <Slider aria-label="Brightness" value={[brightness]} onValueChange={([value]) => setBrightness(value)}
        aria-valuetext={`${brightness}%`} />
      <output>{brightness}%</output>
    </div>
  );
}

const segmentItems = [
  { value: "overview", label: "Overview" },
  { value: "motion", label: "Motion" },
  { value: "optics", label: "Optics" },
];

function SegmentsPreview() {
  return <SegmentedControl aria-label="Category" items={segmentItems} defaultValue="motion" itemWidth={80} />;
}

const destinations = [
  { label: "Home", icon: Home, text: "Recent projects" },
  { label: "Search", icon: Search, text: "Search library" },
  { label: "Saved", icon: Bookmark, text: "Saved palettes" },
];

function TabBarPreview() {
  return (
    <Tabs defaultValue="Home" className="demo-tab-bar">
      {destinations.map(({ label, text }) => <TabsContent key={label} value={label}>{text}</TabsContent>)}
      <TabsList aria-label="Library">
        {destinations.map(({ label, icon: Icon }) => (
          <TabsTrigger key={label} value={label}><Icon aria-hidden />{label}</TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

function SurfacePreview() {
  const [light, setLight] = useState(false);
  const Icon = light ? Moon : Sun;

  return (
    <LiquidGlass
      width={224}
      height={80}
      borderRadius={40}
      material="panel"
      materialMode={light ? "light" : "dark"}
      className="glass-pill-surface"
    >
      <button
        type="button"
        className="surface-toggle"
        onClick={() => setLight(current => !current)}
      >
        <Icon size={21} aria-hidden />
        {light ? "Switch to dark" : "Switch to light"}
      </button>
    </LiquidGlass>
  );
}

const iconButtons = [
  { icon: Heart, label: "Like" },
  { icon: Bookmark, label: "Bookmark" },
  { icon: Star, label: "Favorite" },
];

function IconActions({ pill, magnetic }: { pill?: boolean; magnetic?: boolean }) {
  const [selected, setSelected] = useState(["Like"]);
  return (
    <div className="installation-preview__icons">
      {iconButtons.map(({ icon: Icon, label }) => {
        const pressed = selected.includes(label);
        const action = {
          "aria-label": label,
          "aria-pressed": pressed,
          onClick: () => setSelected(items => items.includes(label)
            ? items.filter(item => item !== label) : [...items, label]),
        };
        return pill ? (
          <GlassIconPill key={label} size={48}>
            <button type="button" {...action}><Icon size={20} aria-hidden /></button>
          </GlassIconPill>
        ) : (
          <IconButton key={label} size="lg" {...action} data-ios-pointer-proximity={magnetic ? 48 : undefined}>
            <Icon aria-hidden />
          </IconButton>
        );
      })}
    </div>
  );
}

function CapsulePreview() {
  const bounds = useRef<HTMLDivElement>(null);
  return (
    <div ref={bounds} className="installation-preview__capsule">
      <LiquidGlassCapsule
        width={168}
        height={120}
        borderRadius={60}
        material="navigation"
        dragConstraints={bounds}
      >
        <span className="installation-preview__label">Drag</span>
      </LiquidGlassCapsule>
    </div>
  );
}

function MenuDemo() {
  const [open, setOpen] = useState(true);
  const { clearHoveredItem, hoveredItem, syncHoveredItem } = useMorphMenuHover();

  function changeOpen(next: boolean) {
    clearHoveredItem();
    setOpen(next);
  }

  return (
    <div className="demo-menu">
      <MorphMenu.Root
        open={open}
        onOpenChange={changeOpen}
        direction="bottom"
        anchor="start"
        visualDuration={0.28}
        bounce={0}
      >
        <MorphMenu.Container
          buttonSize={48}
          menuWidth={248}
          menuRadius={popupSurface.borderRadius}
          buttonRadius={24}
          offset={12}
          className="component-menu__shell"
          material={popupSurface.material}
        >
          <MorphMenu.Trigger
            aria-label={open ? "Close menu" : "Open menu"}
            className="navigation-menu__trigger"
          >
            <HugeiconsIcon
              icon={Menu01Icon}
              altIcon={Cancel01Icon}
              showAlt={open}
              size={20}
              color="currentColor"
              strokeWidth={1.75}
              aria-hidden
            />
          </MorphMenu.Trigger>
          <MorphMenu.Content
            className="navigation-menu__content"
            onPointerLeave={clearHoveredItem}
          >
            <div className="navigation-menu__items">
              <MorphMenuHoverFill hoveredItem={hoveredItem} />
              {topNavigationItems.map(({ label, href }) => (
                <div key={href} role="none" onPointerEnter={syncHoveredItem}>
                  <Link
                    role="menuitem"
                    to={href}
                    tabIndex={open ? 0 : -1}
                    className="navigation-menu__item"
                    onClick={() => changeOpen(false)}
                  >
                    {label}
                  </Link>
                </div>
              ))}
            </div>
          </MorphMenu.Content>
        </MorphMenu.Container>
      </MorphMenu.Root>
    </div>
  );
}

const art = "/images/Carousel Background";

export const registryGroups = [
  {
    name: "Controls",
    items: [
      { name: "button", title: "Button", icon: SquareMousePointer, demo: ButtonPreview,
        description: "Actions and links", hint: "Click to save. Hold and drag to stretch the button.", background: `${art}/04-refraction.png` },
      { name: "icon-button", title: "Icon Button", icon: Star, demo: IconActions,
        description: "A circular action", hint: "Toggle each icon independently.", background: `${art}/03-edge.png` },
      { name: "switch", title: "Switch", icon: ToggleRight, demo: SwitchPreview,
        description: "An on or off setting", hint: "Click or press Space to toggle. Hold and drag to preview the change.", background: `${art}/07-sphere.png` },
      { name: "slider", title: "Slider", icon: SlidersHorizontal, demo: SliderPreview,
        description: "A value or range", hint: "Hold to lift the glass thumb. Drag or use the arrow keys to adjust.", background: `${art}/02-chroma.png` },
      { name: "segmented-control", title: "Segmented Control", icon: Columns3, demo: SegmentsPreview,
        description: "A draggable selection", hint: "Drag the selection or choose a segment.", background: `${art}/06-blur.png` },
      { name: "tab-bar", title: "Tab Bar", icon: PanelBottom, demo: TabBarPreview,
        description: "Tabs with linked panels", hint: "Use the bottom bar to switch panels.", background: `${art}/05-shape.png` },
    ],
  },
  {
    name: "Compositions",
    items: [
      { name: "liquid-glass", title: "Glass Surface", icon: Layers, demo: SurfacePreview,
        description: "A wrapper for custom content", hint: "Compare light and dark glass.", background: `${art}/04-refraction.png` },
      { name: "liquid-glass-icon-pill", title: "Icon Pill", icon: CircleDot, demo: () => <IconActions pill />,
        description: "Glass for existing icon actions", hint: "Tap an icon to select it.", background: `${art}/03-edge.png` },
      { name: "liquid-glass-magnetic-pointer", title: "Magnetic Pointer", icon: MousePointer2, demo: () => <IconActions magnetic />,
        description: "Controls that follow the cursor", hint: "Move your pointer close to an icon.", background: `${art}/01-pointer.png` },
      { name: "liquid-glass-navigation", title: "Navigation", icon: GalleryHorizontal, demo: SegmentsPreview,
        description: "Links with a sliding selection", hint: "Drag the selection or tap a tab.", background: `${art}/07-sphere.png` },
      { name: "liquid-glass-capsule", title: "Capsule", icon: GripHorizontal, demo: CapsulePreview,
        description: "A draggable, flexible lens", hint: "Drag the capsule and release it.", background: `${art}/06-blur.png` },
      { name: "liquid-glass-menu", title: "Morph Menu", icon: Menu, demo: MenuDemo,
        description: "A trigger and popup menu", hint: "Click the button to open or close the menu.", background: `${art}/05-shape.png` },
    ],
  },
] as const;

export type RegistryPackage = (typeof registryGroups)[number]["items"][number];
