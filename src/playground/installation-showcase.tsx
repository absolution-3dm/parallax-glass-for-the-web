"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { cancelFrame, frame, useMotionValue, useSpring } from "motion/react";
import {
  ArrowUpRight, Bookmark, ChevronRight,
  CircleDot, Columns3, GripHorizontal, Heart, Layers, Menu, Moon, MousePointer2,
  SlidersHorizontal, Star, Sun, Zap,
} from "lucide-react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Cancel01Icon,
  Home01Icon,
  Menu01Icon,
  Search01Icon,
  Settings01Icon,
} from "@hugeicons/core-free-icons";
import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { GlassIconPill } from "../../registry/liquid-glass/compositions/glass-icon-pill";
import { GlassSegmentedControl } from "../../registry/liquid-glass/compositions/glass-segmented-control";
import { GlassShellBackdrop } from "../../registry/liquid-glass/compositions/glass-shell-backdrop";
import { LiquidGlassCapsule } from "../../registry/liquid-glass/compositions/liquid-glass-capsule";
import {
  MorphMenuHoverFill,
  useMorphMenuHover,
} from "../../registry/liquid-glass/compositions/morph-menu-hover";
import { MorphMenu } from "../../registry/liquid-glass/compositions/morph-menu";
import { preloadVercelImage } from "../lib/vercel-image";
import { GITHUB_REPOSITORY, SITE_ORIGIN } from "../seo";
import { CodeBlock } from "./code-block";
import { topNavigationItems } from "./data";
import { installationExample, type ExampleLayout } from "./installation-examples";
import { popupSettings, popupSurface } from "./popup-glass";
import { ShowcaseCard } from "./showcase-card";

const CAROUSEL_BG = "/images/Carousel Background";

const segmentItems = [
  { value: "overview", label: "Overview" },
  { value: "motion", label: "Motion" },
  { value: "optics", label: "Optics" },
];

const iconTargets = [
  { icon: Home01Icon, label: "Home" },
  { icon: Search01Icon, label: "Search" },
  { icon: Settings01Icon, label: "Settings" },
] as const;

const MAX_ATTRACTION_PX = 5;
const ATTRACTION_CURVE_EXPONENT = 1.1;
const ATTRACTION_PROXIMITY_PX = 24;
const ATTRACTION_EDGE_RAMP_PX = 24;
const REST_CURSOR = { x: 0.62, y: 0.42 };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function mapAttraction(relativePosition: number, maxAttraction: number) {
  const normalized = clamp(relativePosition, -1, 1);
  return (
    Math.sign(normalized) *
    Math.pow(Math.abs(normalized), ATTRACTION_CURVE_EXPONENT) *
    maxAttraction
  );
}

function getOutsideDistance(
  pointerX: number,
  pointerY: number,
  left: number,
  top: number,
  width: number,
  height: number,
) {
  const dx = Math.max(left - pointerX, 0, pointerX - (left + width));
  const dy = Math.max(top - pointerY, 0, pointerY - (top + height));
  return Math.hypot(dx, dy);
}

function getAttractionDepth(
  pointerX: number,
  pointerY: number,
  left: number,
  top: number,
  width: number,
  height: number,
) {
  return Math.max(
    0,
    Math.min(
      pointerX - left,
      left + width - pointerX,
      pointerY - top,
      top + height - pointerY,
    ),
  );
}

function applyAttractionEnvelope(
  x: number,
  y: number,
  insideDepth: number,
  outsideDistance: number,
  proximity: number,
) {
  const fieldDepth = proximity - outsideDistance + insideDepth;
  const rampLength = Math.max(proximity + ATTRACTION_EDGE_RAMP_PX, 1);
  const progress = clamp(fieldDepth / rampLength, 0, 1);
  const easedProgress = progress * progress * (3 - 2 * progress);
  return { x: x * easedProgress, y: y * easedProgress };
}

const registryPackages = [
  {
    name: "liquid-glass",
    title: "Glass Surface",
    icon: Layers,
    description: "A wrapper for buttons and panels",
    hint: "Compare light and dark glass.",
    background: `${CAROUSEL_BG}/04-refraction.png`,
  },
  {
    name: "liquid-glass-icon-pill",
    title: "Icon Pill",
    icon: CircleDot,
    description: "Circular glass for icon buttons",
    hint: "Tap an icon to select it.",
    background: `${CAROUSEL_BG}/03-edge.png`,
  },
  {
    name: "liquid-glass-magnetic-pointer",
    title: "Magnetic Pointer",
    icon: MousePointer2,
    description: "Controls that follow the cursor",
    hint: "Move across the icons to pull them toward the pointer.",
    background: `${CAROUSEL_BG}/01-pointer.png`,
  },
  {
    name: "liquid-glass-navigation",
    title: "Navigation",
    icon: Columns3,
    description: "Tabs with a sliding selection",
    hint: "Drag the selection or tap a tab.",
    background: `${CAROUSEL_BG}/07-sphere.png`,
  },
  {
    name: "liquid-glass-capsule",
    title: "Capsule",
    icon: GripHorizontal,
    description: "A draggable, flexible lens",
    hint: "Drag the capsule and release it to see it spring back into shape.",
    background: `${CAROUSEL_BG}/06-blur.png`,
  },
  {
    name: "liquid-glass-menu",
    title: "Morph Menu",
    icon: Menu,
    description: "A button that opens a popup menu",
    hint: "Click the button to open or close the menu.",
    background: `${CAROUSEL_BG}/05-shape.png`,
  },
] as const;

type RegistryPackage = (typeof registryPackages)[number];

function InstallationMorphMenu() {
  const [open, setOpen] = useState(true);
  const { clearHoveredItem, hoveredItem, syncHoveredItem } = useMorphMenuHover();

  function changeOpen(next: boolean) {
    clearHoveredItem();
    setOpen(next);
  }

  return (
    <div className="showcase-card__menu-preview">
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
          backdrop={<GlassShellBackdrop {...popupSurface} />}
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
                  <a
                    role="menuitem"
                    href={href}
                    tabIndex={open ? 0 : -1}
                    className="navigation-menu__item"
                    onClick={() => changeOpen(false)}
                  >
                    {label}
                  </a>
                </div>
              ))}
            </div>
          </MorphMenu.Content>
        </MorphMenu.Container>
      </MorphMenu.Root>
    </div>
  );
}

function InstallationPointerPreview() {
  const stageRef = useRef<HTMLDivElement>(null);
  const targetRefs = useRef<Array<HTMLDivElement | null>>([]);
  const cursorRef = useRef<SVGSVGElement>(null);
  const cursorTargetX = useMotionValue(REST_CURSOR.x);
  const cursorTargetY = useMotionValue(REST_CURSOR.y);
  const cursorX = useSpring(cursorTargetX, { stiffness: 430, damping: 38, mass: 0.65 });
  const cursorY = useSpring(cursorTargetY, { stiffness: 430, damping: 38, mass: 0.65 });

  useEffect(() => {
    const offsets = iconTargets.map(() => ({ x: 0, y: 0 }));
    // Both springs update in Motion's update phase. Read layout once before
    // painting the cursor and all three targets, without a React render.
    const paint = () => {
      const stage = stageRef.current;
      const cursor = cursorRef.current;
      if (!stage || !cursor) return;
      const x = cursorX.get();
      const y = cursorY.get();
      const bounds = stage.getBoundingClientRect();
      const pointerX = bounds.left + x * bounds.width;
      const pointerY = bounds.top + y * bounds.height;
      const next = targetRefs.current.map((target, index) => {
        if (!target) return { x: 0, y: 0 };
        const rect = target.getBoundingClientRect();
        const left = rect.left - offsets[index].x;
        const top = rect.top - offsets[index].y;
        const centerX = left + rect.width / 2;
        const centerY = top + rect.height / 2;
        const relativeX = (pointerX - centerX) / Math.max(rect.width / 2, 1);
        const relativeY = (pointerY - centerY) / Math.max(rect.height / 2, 1);
        const mappedX = mapAttraction(relativeX, MAX_ATTRACTION_PX);
        const mappedY = mapAttraction(relativeY, MAX_ATTRACTION_PX);
        const depth = getAttractionDepth(
          pointerX,
          pointerY,
          left,
          top,
          rect.width,
          rect.height,
        );
        const outsideDistance = getOutsideDistance(
          pointerX,
          pointerY,
          left,
          top,
          rect.width,
          rect.height,
        );
        if (outsideDistance > ATTRACTION_PROXIMITY_PX && depth === 0) {
          return { x: 0, y: 0 };
        }
        return applyAttractionEnvelope(
          mappedX,
          mappedY,
          depth,
          outsideDistance,
          ATTRACTION_PROXIMITY_PX,
        );
      });
      cursor.style.left = `${x * 100}%`;
      cursor.style.top = `${y * 100}%`;
      next.forEach((offset, index) => {
        const target = targetRefs.current[index];
        if (!target || (offset.x === offsets[index].x && offset.y === offsets[index].y)) return;
        offsets[index] = offset;
        target.style.transform = `translate3d(${offset.x}px, ${offset.y}px, 0)`;
      });
    };
    const sync = () => frame.preRender(paint);
    const unsubscribeX = cursorX.on("change", sync);
    const unsubscribeY = cursorY.on("change", sync);
    sync();
    return () => {
      unsubscribeX();
      unsubscribeY();
      cancelFrame(paint);
      for (const target of targetRefs.current) target?.style.removeProperty("transform");
    };
  }, [cursorX, cursorY]);

  const followPointer = (event: ReactPointerEvent<HTMLElement>) => {
    const stage = stageRef.current;
    if (!stage) return;
    const bounds = stage.getBoundingClientRect();
    cursorTargetX.set((event.clientX - bounds.left) / bounds.width);
    cursorTargetY.set((event.clientY - bounds.top) / bounds.height);
  };

  const resetPreview = () => {
    cursorTargetX.set(REST_CURSOR.x);
    cursorTargetY.set(REST_CURSOR.y);
  };

  return (
    <div
      ref={stageRef}
      className="installation-preview__magnetic"
      onPointerEnter={followPointer}
      onPointerMove={followPointer}
      onPointerCancel={resetPreview}
      onPointerLeave={resetPreview}
    >
      <div className="installation-preview__icons">
        {iconTargets.map(({ icon, label }, index) => (
          <div
            key={label}
            ref={(node) => {
              targetRefs.current[index] = node;
            }}
            className="installation-preview__magnetic-target"
          >
            <GlassIconPill size={48} material="navigation">
              <HugeiconsIcon
                icon={icon}
                size={20}
                color="currentColor"
                strokeWidth={1.75}
                aria-hidden
              />
            </GlassIconPill>
          </div>
        ))}
      </div>
      <MousePointer2
        ref={cursorRef}
        className="showcase-card__mock-pointer"
        style={{
          left: `${REST_CURSOR.x * 100}%`,
          top: `${REST_CURSOR.y * 100}%`,
        }}
        aria-hidden
      />
    </div>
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

function IconPillPreview() {
  const [selected, setSelected] = useState(["Like"]);

  return (
    <div className="installation-preview__icons">
      {iconButtons.map(({ icon: Icon, label }) => (
        <GlassIconPill key={label} size={56}>
          <button
            type="button"
            aria-label={label}
            aria-pressed={selected.includes(label)}
            className="showcase-card__icon-button"
            onClick={() => setSelected(current => current.includes(label)
              ? current.filter(item => item !== label)
              : [...current, label])}
          >
            <Icon size={22} aria-hidden />
          </button>
        </GlassIconPill>
      ))}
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

function renderPreview(name: RegistryPackage["name"]): {
  stageClassName?: string;
  children: ReactNode;
  mockPointer?: boolean;
} {
  switch (name) {
    case "liquid-glass":
      return { children: <SurfacePreview /> };
    case "liquid-glass-icon-pill":
      return { children: <IconPillPreview /> };
    case "liquid-glass-magnetic-pointer":
      return {
        mockPointer: true,
        children: <InstallationPointerPreview />,
      };
    case "liquid-glass-navigation":
      return {
        children: <InstallationNavigationPreview />,
      };
    case "liquid-glass-capsule":
      return {
        children: <CapsulePreview />,
      };
    case "liquid-glass-menu":
      return {
        stageClassName: "showcase-card__menu-states",
        children: <InstallationMorphMenu />,
      };
  }
}

function InstallationNavigationPreview() {
  const [value, setValue] = useState("motion");

  return (
    <GlassSegmentedControl
      items={segmentItems}
      value={value}
      onValueChange={setValue}
      itemWidth={80}
      itemHeight={40}
      padding={4}
      radialExpansion={8}
      material="navigation"
      pressedMaterial="selectionPressed"
      itemClassName="segment-item"
    />
  );
}

export function ComponentsShowcase() {
  const [activePackage, setActivePackage] = useState<RegistryPackage>(registryPackages[0]);

  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver === "undefined") return;
    // Warm alternate scenes shortly before the user can switch components.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      for (const item of registryPackages.slice(1)) preloadVercelImage(item.background);
    }, { rootMargin: "400px 0px" });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  const preview = renderPreview(activePackage.name);

  return (
    <>
      <div className="home-region" id="components">
        <section ref={sectionRef} className="component-section installation-section installation-intro" id="installation">
          <div className="section-heading">
            <h2>Install React components</h2>
            <p>Choose a component, run the command at your shadcn project root, then copy a TSX example.</p>
            <a href="/liquid-glass-shadcn">
              Installation guide <ArrowUpRight size={16} aria-hidden />
            </a>
          </div>
        </section>
      </div>
      <div className="home-region installation-section">
        <div className="installation-split">
          <div className="component-picker" role="radiogroup" aria-label="Component to install">
            {registryPackages.map(item => (
              <label key={item.name} className="component-choice">
                <input
                  type="radio"
                  name="component"
                  value={item.name}
                  checked={item.name === activePackage.name}
                  onChange={() => setActivePackage(item)}
                  aria-label={item.title}
                />
                <item.icon className="component-choice__icon" size={20} aria-hidden />
                <span>
                  {item.title}
                  <span className="component-choice__description">{item.description}</span>
                </span>
                <ChevronRight className="component-choice__arrow" size={16} aria-hidden />
              </label>
            ))}
          </div>

          <div className="installation-demo">
            <ShowcaseCard
              title={activePackage.title}
              background={activePackage.background}
              stageKey={activePackage.name}
              stageClassName={preview.stageClassName}
              settings={activePackage.name === "liquid-glass-menu" ? popupSettings : undefined}
              className={`installation-preview${preview.mockPointer ? " showcase-card--pointer-demo" : ""}`}
              data-ios-pointer-suppress={preview.mockPointer ? "" : undefined}
            >
              {preview.children}
              <p className="showcase-card__description" aria-live="polite">{activePackage.hint}</p>
            </ShowcaseCard>
            <InstallCommand item={activePackage} />
          </div>
        </div>
      </div>
      <div className="home-region installation-section installation-details">
        <div className="installation-split installation-usage">
          <UsageExample item={activePackage} />
          <PerformanceNotes pointer={activePackage.name === "liquid-glass-magnetic-pointer"} />
        </div>
      </div>
    </>
  );
}

function InstallCommand({ item }: { item: RegistryPackage }) {
  const [origin, setOrigin] = useState(SITE_ORIGIN);
  const [packageManager, setPackageManager] = useState<"pnpm" | "npm">("pnpm");

  useLayoutEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const runner = packageManager === "pnpm" ? "pnpm dlx" : "npx";
  return (
    <CodeBlock
      label={`install command for ${item.title}`}
      copyLabel="Copy command"
      code={`${runner} shadcn@latest add ${origin}/r/${item.name}.json`}
      language="bash"
      headerControl={
        <div className="code-options" role="group" aria-label="Package manager">
          {(["pnpm", "npm"] as const).map(manager => (
            <button
              key={manager}
              type="button"
              aria-pressed={packageManager === manager}
              onClick={() => setPackageManager(manager)}
            >
              {manager}
            </button>
          ))}
        </div>
      }
    />
  );
}

const layouts: { value: ExampleLayout; label: string }[] = [
  { value: "card", label: "Card" },
  { value: "navigation", label: "Fixed navigation" },
  { value: "sections", label: "Scrolling page" },
];

function UsageExample({ item }: { item: RegistryPackage }) {
  const [layout, setLayout] = useState(layouts[0]);

  return (
    <div className="installation-example">
      <h3>{item.title} example</h3>
      <CodeBlock
        label={`${item.title} ${layout.label.toLowerCase()} example`}
        copyLabel="Copy TSX"
        code={installationExample(item.name, layout.value)}
        showMeta={false}
        headerControl={
          <div className="code-options" role="group" aria-label="Example layout">
            {layouts.map(option => (
              <button
                key={option.value}
                type="button"
                aria-pressed={layout.value === option.value}
                onClick={() => setLayout(option)}
              >
                {option.label}
              </button>
            ))}
          </div>
        }
      />
    </div>
  );
}

function PerformanceNotes({ pointer }: { pointer: boolean }) {
  return (
    <div className="installation-notes">
      <h3>Performance</h3>
      <h4><Zap size={16} aria-hidden />Automatic</h4>
      {pointer ? (
        <p>Magnetic Pointer works on native controls without a WebGL stage. It tracks fine pointers and stops animating when the controls settle.</p>
      ) : (
        <>
          <p>Wrap your app in <code>GlassRoot</code> once. It loads WebGL near the viewport and keeps CSS glass wherever refraction is unavailable.</p>
          <p>It measures each lens, draws up to eight in one refraction pass and skips idle frames. Moving a lens reuses the cached background and blur until the scene changes.</p>
        </>
      )}
      <h4><SlidersHorizontal size={16} aria-hidden />Configure as needed</h4>
      {pointer ? (
        <p>Mount <code>IOSPointer</code> once and mark each button or link with <code>data-ios-pointer-target</code>. The examples include the styles for the effect.</p>
      ) : (
        <>
          <p>Keep the fixed navigation and scrolling content as siblings in the DOM.</p>
          <p>For a single fixed bar, add <code>data-glass-regions="native"</code> to the scrolling container. Stack full-width, opaque sections without gaps or overlaps.</p>
          <p>Leave <code>quality</code> on <code>auto</code> for adaptive resolution, or use <code>balanced</code> to cap the pixel ratio at 1.5.</p>
          <details>
            <summary>Animated backgrounds</summary>
            <p>
              The floating panes render over artwork in an inert frame. The navigation samples
              the area behind it as you scroll. Text and icons stay at device resolution.
            </p>
            <a href={`${GITHUB_REPOSITORY}/blob/main/docs/glass-refraction.md#scrolling-backdrops`}>
              Layout requirements <ArrowUpRight size={15} aria-hidden />
            </a>
          </details>
        </>
      )}
    </div>
  );
}
