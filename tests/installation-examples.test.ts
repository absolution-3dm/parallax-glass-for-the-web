import { resolve } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";
import registry from "../registry.json";
import { installationExample, type RegistryName } from "../src/playground/installation-examples";
import config from "../tsconfig.app.json";

const components: Record<RegistryName, string> = {
  "liquid-glass": "LiquidGlass",
  "liquid-glass-icon-pill": "GlassIconPill",
  "liquid-glass-magnetic-pointer": "IOSPointer",
  "liquid-glass-navigation": "GlassSegmentedControl",
  "liquid-glass-capsule": "LiquidGlassCapsule",
  "liquid-glass-menu": "MorphMenu.Root",
};

const layouts = ["card", "navigation", "sections"] as const;
const examples = (Object.keys(components) as RegistryName[]).flatMap(name =>
  layouts.map(layout => {
    const file = resolve(import.meta.dirname, `${name}-${layout}.tsx`);
    const source = ts.createSourceFile(file, installationExample(name, layout), ts.ScriptTarget.Latest, true);
    return { name, layout, source };
  }),
);

it("type-checks all installation snippets against the shipped components", () => {
  // Share one program and resolve the consumer's component alias to the registry source.
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, resolve(import.meta.dirname, ".."), {
    paths: { "@/components/*": ["registry/*"] },
    types: ["react"],
  });
  const files = new Map(examples.map(({ source }) => [source.fileName, source]));
  const host = ts.createCompilerHost(options);
  const readSource = host.getSourceFile;
  host.getSourceFile = (name, ...args) => files.get(name) ?? readSource(name, ...args);
  const program = ts.createProgram([...files.keys()], options, host);
  expect(ts.formatDiagnostics(ts.getPreEmitDiagnostics(program), host)).toBe("");
});

it.each(examples)("$name uses its own files and controls for $layout", ({ name, layout, source }) => {
  const { files } = registry.items.find(item => item.name === name)!;
  const allowed = new Set(files.map(({ target }) => "@/" + target.replace(/(?:\/index)?\.tsx?$/, "")));
  allowed.add("react");
  for (const { fileName } of ts.preProcessFile(source.text, true, true).importedFiles) {
    expect(allowed).toContain(fileName);
  }

  const tags: { tag: string; props: string[] }[] = [];
  function visit(node: ts.Node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const props = node.attributes.properties.filter(ts.isJsxAttribute).map(prop => prop.name.getText(source));
      tags.push({ tag: node.tagName.getText(source), props });
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  expect(tags.map(({ tag }) => tag)).toContain(components[name]);
  const stages = tags.filter(({ tag }) => tag === "LiquidGlassStage");
  if (name === "liquid-glass-magnetic-pointer") {
    expect(stages).toHaveLength(0);
    expect(tags.some(({ props }) => props.includes("data-ios-pointer-target"))).toBe(true);
    return;
  }
  expect(stages).toHaveLength(1);
  expect(stages[0].props).toContain("backdrop");
  expect(stages[0].props.includes("viewport")).toBe(layout !== "card");
  expect(tags.some(({ props }) => props.includes("data-glass-regions"))).toBe(layout === "sections");
  if (layout === "sections") expect(stages[0].props).toContain("maxPixelRatio");
});
