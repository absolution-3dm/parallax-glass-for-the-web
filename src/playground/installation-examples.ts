export type ExampleLayout = "card" | "navigation" | "sections";
export type RegistryName = keyof typeof imports;

const base = "@/components/liquid-glass";
const imports = {
  "liquid-glass": `import { LiquidGlass } from "${base}/liquid-glass";`,
  "liquid-glass-icon-pill": `import { GlassIconPill } from "${base}/compositions/glass-icon-pill";`,
  "liquid-glass-magnetic-pointer": `import { IOSPointer } from "${base}/compositions/ios-pointer";
import "${base}/compositions/liquid-glass-compositions.css";`,
  "liquid-glass-navigation": `import { GlassSegmentedControl } from "${base}/compositions/glass-segmented-control";`,
  "liquid-glass-capsule": `import { LiquidGlassCapsule } from "${base}/compositions/liquid-glass-capsule";`,
  "liquid-glass-menu": `import { MorphMenu } from "${base}/compositions/morph-menu";
import { GlassShellBackdrop } from "${base}/compositions/glass-shell-backdrop";`,
};

const scenes = `const scenes = [
  { name: "Dawn", color: "#e77f81" },
  { name: "Noon", color: "#38adc4" },
  { name: "Dusk", color: "#9063e4" },
];`;

const jump = `function jumpTo(name: string) {
  const section = document.getElementById(name);
  if (section) window.scrollBy({ top: section.getBoundingClientRect().top });
}`;

function indent(code: string, spaces: number) {
  return code.replace(/^./gm, match => " ".repeat(spaces) + match);
}

function gradient(color: string) {
  return `repeating-linear-gradient(125deg, #172040, ${color} 56px, #172040 112px)`;
}

function page(regions: boolean) {
  return `<main${regions ? ' data-glass-regions=""' : ""}>
  {scenes.map(({ name, color }) => (
    <section key={name} id={name} style={{
      minHeight: "100dvh", display: "grid", placeItems: "center", color: "white",
      background: \`${gradient("${color}")}\`,
    }}>
      <h2 style={{ fontSize: "10vw" }}>{name}</h2>
    </section>
  ))}
</main>`;
}

function controls(name: RegistryName, layout: ExampleLayout) {
  const card = layout === "card";
  switch (name) {
    case "liquid-glass":
      return card ? `<LiquidGlass width={180} height={56} borderRadius={28} material="control">
  <button type="button" aria-pressed={saved} onClick={() => setSaved(!saved)}>
    {saved ? "Saved" : "Save palette"}
  </button>
</LiquidGlass>` : `<LiquidGlass width={240} height={52} borderRadius={26} material="navigation">
  <nav style={{ display: "flex", gap: 20 }}>
    {scenes.map(({ name }) => (
      <button key={name} type="button" onClick={() => jumpTo(name)}>{name}</button>
    ))}
  </nav>
</LiquidGlass>`;
    case "liquid-glass-icon-pill":
      return card ? `<GlassIconPill size={60}>
  <button
    type="button" aria-label="Favorite" aria-pressed={saved}
    style={{ fontSize: 28, width: "100%", height: "100%" }}
    onClick={() => setSaved(!saved)}
  >
    {saved ? "★" : "☆"}
  </button>
</GlassIconPill>` : `<nav style={{ display: "flex", gap: 12 }}>
  {["Dawn", "Dusk"].map((name, index) => (
    <GlassIconPill key={name}>
      <button
        type="button" aria-label={"Go to " + name}
        style={{ fontSize: 24, width: "100%", height: "100%" }}
        onClick={() => jumpTo(name)}
      >
        {index === 0 ? "↑" : "↓"}
      </button>
    </GlassIconPill>
  ))}
</nav>`;
    case "liquid-glass-magnetic-pointer":
      if (card) return `<button
  type="button" data-ios-pointer-target="" aria-pressed={saved}
  style={{ background: "#151738", borderRadius: 28, padding: "16px 28px" }}
  onClick={() => setSaved(!saved)}
>
  {saved ? "Saved" : "Save palette"}
</button>`;
      if (layout === "navigation") return `<nav style={{ display: "flex", gap: 12 }}>
  {scenes.map(({ name }) => (
    <a key={name} href={"#" + name} data-ios-pointer-target=""
      style={{ background: "#151738", borderRadius: 24, padding: "12px 16px" }}>
      {name}
    </a>
  ))}
</nav>`;
      return `<a href="#Dawn" data-ios-pointer-target=""
  style={{ display: "block", background: "#151738", borderRadius: 24, padding: "12px 20px" }}>
  ↑ Back to top
</a>`;
    case "liquid-glass-navigation":
      return `<GlassSegmentedControl
  items={scenes.map(({ name }) => ({ label: name, value: name }))}
  value={scene}
  onValueChange={${card ? "setScene" : `name => {
    setScene(name);
    jumpTo(name);
  }`}}
/>`;
    case "liquid-glass-capsule":
      return `<LiquidGlassCapsule
  width={156} height={56} borderRadius={28}
  initial={{ x: 24, y: 24 }} dragConstraints={bounds}
  style={{ position: "absolute", pointerEvents: "auto", touchAction: "none" }}
>
  ${card ? "Drag me" : `<span aria-hidden="true" style={{ marginRight: 12 }}>⠿</span>
  <button
    type="button" style={{ pointerEvents: "auto" }}
    onPointerDownCapture={event => event.stopPropagation()}
    onClick={() => jumpTo("Dawn")}
  >
    Back to top
  </button>`}
</LiquidGlassCapsule>`;
    case "liquid-glass-menu":
      return `<MorphMenu.Root direction="bottom" anchor="center">
  <MorphMenu.Container
    menuWidth={176} offset={8}
    backdrop={<GlassShellBackdrop material="panel" />}
  >
    <MorphMenu.Trigger aria-label="Choose scene">•••</MorphMenu.Trigger>
    <MorphMenu.Content style={{ padding: 12 }}>
      {scenes.map(({ name }) => (
        <MorphMenu.Item key={name} style={{ padding: "8px 12px" }}
          onSelect={() => ${card ? "setScene" : "jumpTo"}(name)}>
          {name}
        </MorphMenu.Item>
      ))}
    </MorphMenu.Content>
  </MorphMenu.Container>
</MorphMenu.Root>`;
  }
}

export function installationExample(name: RegistryName, layout: ExampleLayout): string {
  const card = layout === "card";
  const pointer = name === "liquid-glass-magnetic-pointer";
  const capsule = name === "liquid-glass-capsule";
  const menu = name === "liquid-glass-menu";
  const chooseScene = name === "liquid-glass-navigation" || (menu && card);
  const hook = capsule ? "useRef" : card || chooseScene ? "useState" : null;
  const preamble = [
    hook && `import { ${hook} } from "react";`,
    !pointer && `import { LiquidGlassStage } from "${base}/liquid-glass-stage";`,
    imports[name],
  ].filter(Boolean).join("\n");
  const setup = [];
  if (capsule) setup.push("const bounds = useRef<HTMLDivElement>(null);");
  else if (chooseScene) {
    setup.push('const [scene, setScene] = useState("Dawn");');
    if (card) setup.push("const color = scenes.find(item => item.name === scene)?.color;");
  } else if (card) setup.push("const [saved, setSaved] = useState(false);");

  const control = controls(name, layout);
  let example: string;
  if (card) {
    const background = chooseScene ? `\`${gradient("${color}")}\`` : `"${gradient("#9063e4")}"`;
    const style = `height: ${menu ? 384 : 280}, display: "grid", placeItems: "center", color: "white"`;
    const content = capsule ? `<div ref={bounds} style={{ position: "relative", width: "100%", height: "100%" }}>
${indent(control, 2)}
</div>` : control;
    example = pointer ? `<div style={{
  ${style},
  background: ${background},
}}>
  <IOSPointer />
${indent(content, 2)}
</div>` : `<LiquidGlassStage
  style={{ ${style} }}
  backdrop={<div style={{
    height: "100%",
    background: ${background},
  }} />}
>
${indent(content, 2)}
</LiquidGlassStage>`;
  } else {
    const fixed = `<div${capsule ? " ref={bounds}" : ""} style={{
  position: "fixed", top: 20, left: "50%", transform: "translateX(-50%)",
  zIndex: 10, color: "white",${capsule ? '\n  width: "min(92vw, 480px)", height: 140, pointerEvents: "none",' : ""}
}}>
${indent(control, 2)}
</div>`;
    const sections = layout === "sections";
    example = pointer ? `<>
  <IOSPointer />
${indent(fixed, 2)}
${indent(page(false), 2)}
</>` : `<LiquidGlassStage
  viewport${sections ? "\n  maxPixelRatio={1.5}" : ""}
  backdrop={
${indent(page(sections), 4)}
  }
>
${indent(fixed, 2)}
</LiquidGlassStage>`;
  }

  return [
    '"use client";',
    preamble,
    (!card || chooseScene) && scenes,
    !card && !pointer && jump,
    `export default function ${card ? "SceneCard" : "ScenePage"}() {
${setup.map(line => "  " + line + "\n").join("")}  return (
${indent(example, 4)}
  );
}`,
  ].filter(Boolean).join("\n\n");
}
