export type ExampleLayout = "card" | "navigation" | "sections";
export type RegistryName = keyof typeof imports;

const base = "@/components/liquid-glass";
const imports = {
  button: `import { Button } from "${base}/button";`,
  "icon-button": `import { IconButton } from "${base}/icon-button";`,
  switch: `import { Switch } from "${base}/switch";`,
  slider: `import { Slider } from "${base}/slider";`,
  "segmented-control": `import { SegmentedControl } from "${base}/segmented-control";`,
  "tab-bar": `import { Tabs, TabsList, TabsTrigger, TabsContent } from "${base}/tab-bar";`,
  "liquid-glass": `import { LiquidGlass } from "${base}/liquid-glass";`,
  "liquid-glass-icon-pill": `import { GlassIconPill } from "${base}/compositions/glass-icon-pill";`,
  "liquid-glass-magnetic-pointer": `import { IOSPointer } from "${base}/compositions/ios-pointer";`,
  "liquid-glass-navigation": `import { GlassSegmentedControl } from "${base}/compositions/glass-segmented-control";`,
  "liquid-glass-capsule": `import { LiquidGlassCapsule } from "${base}/compositions/liquid-glass-capsule";`,
  "liquid-glass-menu": `import { MorphMenu } from "${base}/compositions/morph-menu";`,
};

const scenes = `const scenes = [
  { name: "Dawn", color: "#e77f81" },
  { name: "Noon", color: "#38adc4" },
  { name: "Dusk", color: "#9063e4" },
];`;

const jump = `function jumpTo(name: string) {
  document.getElementById(name)?.scrollIntoView({ block: "start" });
}`;

function indent(code: string, spaces: number) {
  return code.replace(/^./gm, match => " ".repeat(spaces) + match);
}

function gradient(color: string) {
  return `repeating-linear-gradient(125deg, #172040, ${color} 56px, #172040 112px)`;
}

function controls(name: RegistryName, layout: ExampleLayout) {
  const card = layout === "card";
  switch (name) {
    case "button":
      return card ? `<Button size="lg" aria-pressed={saved} onClick={() => setSaved(!saved)}>
  <span aria-hidden>{saved ? "✓" : "+"}</span>
  {saved ? "Saved" : "Save palette"}
</Button>` : `<Button asChild><a href="#Dawn">Back to top</a></Button>`;
    case "icon-button":
      return card ? `<IconButton aria-label="Favorite" aria-pressed={saved} onClick={() => setSaved(!saved)}>
  <span aria-hidden>{saved ? "★" : "☆"}</span>
</IconButton>` : `<IconButton aria-label="Back to top" onClick={() => jumpTo("Dawn")}>
  <span aria-hidden>↑</span>
</IconButton>`;
    case "switch":
      return `<label style={{ display: "flex", alignItems: "center", gap: 12 }}>
  Notifications
  <Switch defaultChecked name="notifications" />
</label>`;
    case "slider":
      return `<div style={{ width: 240, display: "flex", alignItems: "center", gap: 12 }}>
  <Slider aria-label="Brightness" value={brightness} onValueChange={setBrightness} />
  <output>{brightness[0]}%</output>
</div>`;
    case "tab-bar":
      return `<Tabs defaultValue="Dawn"${card ? "" : " onValueChange={jumpTo}"}>
  {scenes.map(({ name }) => (
    <TabsContent key={name} value={name} style={{ textAlign: "center" }}>
      {name} palette
    </TabsContent>
  ))}
  <TabsList aria-label="Palettes">
    {scenes.map(({ name }) => <TabsTrigger key={name} value={name}>{name}</TabsTrigger>)}
  </TabsList>
</Tabs>`;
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
    case "segmented-control":
    case "liquid-glass-navigation":
      return `<${name === "segmented-control" ? "SegmentedControl" : "GlassSegmentedControl"}
  aria-label="Palette"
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
  <MorphMenu.Container menuWidth={176} material="panel">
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

function cardExample(content: string, background: string, height: number) {
  return `<div style={{ position: "relative", overflow: "hidden", height: ${height}, color: "white" }}>
  <div aria-hidden style={{
    position: "absolute", inset: 0,
    background: ${background},
  }} />
  <div style={{ position: "relative", height: "100%", display: "grid", placeItems: "center" }}>
${indent(content, 4)}
  </div>
</div>`;
}

function pageExample(content: string, name: RegistryName, sticky: boolean) {
  const bottom = name === "tab-bar";
  const capsule = name === "liquid-glass-capsule";
  const style = sticky
    ? 'position: "sticky", marginInline: "auto", width: "fit-content", height: 0'
    : 'position: "fixed", left: "50%", transform: "translateX(-50%)"';
  const tag = bottom ? "footer" : "header";
  // Sticky bars overlay the article from the first frame. Keep the drag
  // bounds independent of the bar's zero-height space in the scroll flow.
  const overlay = capsule ? `<div ref={bounds} style={{
  position: "relative", width: "min(92vw, 480px)", height: 140, pointerEvents: "none",
}}>
${indent(content, 2)}
</div>` : sticky && bottom ? `<div style={{ transform: "translateY(-100%)" }}>
${indent(content, 2)}
</div>` : content;
  const bar = `<${tag} style={{
  ${style},
  ${bottom ? "bottom" : "top"}: 20, zIndex: 10, color: "white",
}}>
${indent(overlay, 2)}
</${tag}>`;
  const article = `<main>
  {scenes.map(({ name, color }) => (
    <section key={name} id={name} style={{
      minHeight: "100dvh", display: "grid", placeItems: "center", color: "white",
      background: \`${gradient("${color}")}\`,
    }}>
      <h2>{name}</h2>
    </section>
  ))}
</main>`;
  const blocks = bottom ? [article, bar] : [bar, article];
  return `<div${sticky ? ' style={{ height: "75dvh", overflowY: "auto" }}' : ""}>
${indent(blocks.join("\n"), 2)}
</div>`;
}

export function installationExample(name: RegistryName, layout: ExampleLayout): string {
  const card = layout === "card";
  const pointer = name === "liquid-glass-magnetic-pointer";
  const capsule = name === "liquid-glass-capsule";
  const menu = name === "liquid-glass-menu";
  const chooseScene = name === "segmented-control" || name === "liquid-glass-navigation" || (menu && card);
  const jumps = !card && !pointer && name !== "button" && name !== "switch" && name !== "slider";
  const setup = [];
  if (capsule) setup.push("const bounds = useRef<HTMLDivElement>(null);");
  else if (chooseScene) {
    setup.push('const [scene, setScene] = useState("Dawn");');
    if (card) setup.push("const color = scenes.find(item => item.name === scene)?.color;");
  } else if (name === "slider") setup.push("const [brightness, setBrightness] = useState([65]);");
  else if (card && name !== "switch" && name !== "tab-bar") setup.push("const [saved, setSaved] = useState(false);");

  const preamble = [
    setup.length && `import { ${capsule ? "useRef" : "useState"} } from "react";`,
    !pointer && `import { GlassRoot } from "${base}/glass-root";`,
    imports[name],
  ].filter(Boolean).join("\n");
  const control = controls(name, layout);
  const background = chooseScene ? `\`${gradient("${color}")}\`` : `"${gradient("#9063e4")}"`;
  const content = card && capsule ? `<div ref={bounds} style={{ position: "relative", width: "100%", height: "100%" }}>
${indent(control, 2)}
</div>` : control;
  const body = card ? cardExample(content, background, menu ? 384 : 280)
    : pageExample(content, name, layout === "sections");
  const example = pointer ? `<>
  <IOSPointer />
${indent(body, 2)}
</>` : `<GlassRoot>
${indent(body, 2)}
</GlassRoot>`;

  return [
    '"use client";',
    preamble,
    (!card || chooseScene || name === "tab-bar") && scenes,
    jumps && jump,
    `export default function ${card ? "SceneCard" : "ScenePage"}() {
${setup.map(line => "  " + line + "\n").join("")}  return (
${indent(example, 4)}
  );
}`,
  ].filter(Boolean).join("\n\n");
}
