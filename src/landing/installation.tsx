"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, ChevronRight, Cpu, Layers } from "lucide-react";
import { GlassMaterial } from "../../registry/liquid-glass/glass-root";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../registry/liquid-glass/tab-bar";
import { vercelImageSrcSet, vercelImageUrl } from "../lib/vercel-image";
import { CodeBlock } from "../playground/code-block";
import { registryGroups, type RegistryPackage } from "./component-demos";
import { installationExample } from "../playground/installation-examples";
import { popupSettings } from "../playground/popup-glass";
import { Link } from "../playground/router";
import { GITHUB_REPOSITORY, SITE_ORIGIN } from "../seo";

const layouts = [
  ["card", "Card"],
  ["navigation", "Fixed navigation"],
  ["sections", "Scroll area"],
] as const;

function Preview({ item }: { item: RegistryPackage }) {
  const Demo = item.demo;
  const [manager, setManager] = useState("pnpm");
  const [host, setHost] = useState(SITE_ORIGIN);
  useEffect(() => setHost(window.location.origin), []);
  const runner = manager === "pnpm" ? "pnpm dlx" : "npx";

  return (
    <article className="live-example" aria-label={item.title}>
      <div className="artwork" inert>
        <div className="demo-image" aria-hidden="true">
          <img alt="" src={vercelImageUrl(item.background, 960)}
            srcSet={vercelImageSrcSet(item.background)} sizes="(max-width: 840px) 92vw, 680px" decoding="async" />
        </div>
      </div>
      <h2>{item.title}</h2>
      <p aria-live="polite">{item.hint}</p>
      <div className="demo-controls">
        <GlassMaterial settings={item.name === "liquid-glass-menu" ? popupSettings : undefined}>
          <Demo />
        </GlassMaterial>
      </div>
      <CodeBlock
        label={`install command for ${item.title}`}
        copyLabel="Copy command"
        language="bash"
        code={`${runner} shadcn@latest add ${host}/r/${item.name}.json`}
        headerControl={
          <div role="group" className="code-options" aria-label="Package manager">
            {["pnpm", "npm"].map(id => (
              <button type="button" key={id} aria-pressed={manager === id}
                onClick={() => setManager(id)}>{id}</button>
            ))}
          </div>
        }
      />
    </article>
  );
}

export function InstallationPage() {
  return (
    <section className="catalog catalog-page" aria-labelledby="install-heading">
      <h1 id="install-heading">Install React components</h1>
      <p>
        Choose a component, run the command at your shadcn project root, then copy a TSX example.
        <Link to="/liquid-glass-shadcn">Installation guide <ArrowUpRight size={16} aria-hidden /></Link>
      </p>
      <Installation />
    </section>
  );
}

function Installation() {
  const [itemName, choose] = useState<RegistryPackage["name"]>(registryGroups[0].items[0].name);
  const group = registryGroups.find(entry => entry.items.some(option => option.name === itemName))!;
  const item = group.items.find(option => option.name === itemName)!;
  const [layout, setLayout] = useState<(typeof layouts)[number]>(layouts[0]);
  const pointer = item.name === "liquid-glass-magnetic-pointer";
  return (
    <div className="workbench" id="components">
      <Tabs
        className="catalog-browser"
        value={group.name}
        onValueChange={name => {
          const next = registryGroups.find(entry => entry.name === name);
          if (next) choose(next.items[0].name);
        }}
      >
        <TabsList aria-label="Registry collection">
          {registryGroups.map(({ name }) => <TabsTrigger key={name} value={name}>{name}</TabsTrigger>)}
        </TabsList>
        {registryGroups.map(({ name, items }) => (
          <TabsContent key={name} value={name}>
            <div className="catalog-options" role="radiogroup" aria-label="Component to install">
              {items.map(option => (
                <label key={option.name}>
                  <input type="radio" name="component" value={option.name} aria-label={option.title}
                    checked={itemName === option.name} onChange={() => choose(option.name)} />
                  <option.icon size={20} aria-hidden />
                  <span>{option.title}<small>{option.description}</small></span>
                  <ChevronRight size={16} aria-hidden />
                </label>
              ))}
            </div>
          </TabsContent>
        ))}
      </Tabs>
      <Preview item={item} />
      <aside className="install-help">
        <h2>Performance</h2>
        <h3><Cpu size={16} aria-hidden /> Automatic</h3>
        {pointer ? (
          <p>Magnetic Pointer tracks fine pointers and stops animating when controls settle. It works without WebGL.</p>
        ) : (
          <p>Wrap your app in <code>GlassRoot</code> once. It measures the glass, shares rendering work between nearby controls and uses CSS when refraction is unavailable.</p>
        )}
        <h3><Layers size={16} aria-hidden /> Configure as needed</h3>
        {pointer ? (
          <p>Mount <code>IOSPointer</code> once and mark pointer targets with <code>data-ios-pointer-target</code>.</p>
        ) : (
          <>
            <p>Keep fixed navigation and scrolling content as siblings. Leave <code>quality</code> on <code>auto</code> for adaptive resolution, or choose <code>balanced</code> to cap it at 1.5×.</p>
            <a href={`${GITHUB_REPOSITORY}/blob/main/docs/glass-refraction.md#scrolling-backdrops`}>Rendering guide ↗</a>
          </>
        )}
      </aside>
      <div className="usage">
        <h2>{item.title} example</h2>
        <CodeBlock
          code={installationExample(item.name, layout[0])} showMeta={false} copyLabel="Copy TSX"
          label={`${item.title} ${layout[1].toLowerCase()} example`}
          headerControl={
            <div role="group" className="code-options" aria-label="Example layout">
              {layouts.map(option => (
                <button type="button" key={option[0]} aria-pressed={layout === option}
                  onClick={() => setLayout(option)}>{option[1]}</button>
              ))}
            </div>
          }
        />
      </div>
    </div>
  );
}
