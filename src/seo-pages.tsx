import { GlassControls } from "./playground/glass-controls";
import { ArrowUpRight, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { IOSPointer } from "../registry/liquid-glass/compositions/ios-pointer";
import { GITHUB_REPOSITORY, getSeoRoute, type SeoPath } from "./seo";

const installCommand =
  "pnpm dlx shadcn@latest add https://parallax-glass.vercel.app/r/liquid-glass.json";

function SiteHeader() {
  return (
    <header className="content-site-header">
      <a className="site-brand" href="/">
        Parallax Glass
      </a>
      <nav className="content-site-nav" aria-label="Documentation">
        <a href="/liquid-glass-react">React</a>
        <a href="/liquid-glass-shadcn">shadcn</a>
        <a href="/guides/how-liquid-glass-works">How it works</a>
        <a href="/browser-support">Browsers</a>
        <a href="/customize">Customize</a>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="content-site-footer">
      <a className="site-brand" href="/">Parallax Glass</a>
      <nav aria-label="Project">
        <a href={GITHUB_REPOSITORY}>GitHub</a>
        <a href={`${GITHUB_REPOSITORY}/blob/main/README.md`}>Documentation</a>
        <a href={`${GITHUB_REPOSITORY}/blob/main/LICENSE`}>MIT License</a>
      </nav>
    </footer>
  );
}

function ContentPage({
  path,
  eyebrow,
  intro,
  children,
}: {
  path: Exclude<SeoPath, "/" | "/customize">;
  eyebrow: string;
  intro: string;
  children: ReactNode;
}) {
  const seo = getSeoRoute(path);
  return (
    <div className="page-shell content-page-shell">
      <IOSPointer />
      <div className="static-backdrop" aria-hidden />
      <div className="site-chrome-tint" aria-hidden />
      <SiteHeader />
      <main className="content-page">
        <header className="content-hero">
          <p className="content-eyebrow">{eyebrow}</p>
          <h1>{seo.heading}</h1>
          <p className="content-lede">{intro}</p>
          <div className="content-actions">
            <a className="content-button content-button--primary" href="/customize">
              Open customizer
            </a>
            <a className="content-button" href={GITHUB_REPOSITORY}>
              View source
            </a>
          </div>
        </header>
        <div className="content-body">{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
}

function CodeSample({ children }: { children: string }) {
  return (
    <pre className="content-code">
      <code>{children}</code>
    </pre>
  );
}

const guides = [
  ["/liquid-glass-react", "Using Liquid Glass in React"],
  ["/liquid-glass-shadcn", "Installing with shadcn/ui"],
  ["/guides/how-liquid-glass-works", "How refraction works"],
  ["/browser-support", "Browser support and CSS fallback"],
] as const;

function RelatedLinks({ current }: { current: SeoPath }) {
  return (
    <section className="content-section">
      <h2>Continue exploring</h2>
      <div className="content-link-grid">
        {guides
          .filter(([path]) => path !== current)
          .map(([path, label]) => (
            <a key={path} href={path}>
              {label}<span aria-hidden> →</span>
            </a>
          ))}
      </div>
    </section>
  );
}

export function LiquidGlassReactPage() {
  return (
    <ContentPage
      path="/liquid-glass-react"
      eyebrow="React component"
      intro="Wrap an existing React button in LiquidGlass to add blur and a highlight that follows your pointer. Add LiquidGlassStage to bend the background around its edges."
    >
      <section className="content-section">
        <h2>Start with a single control</h2>
        <CodeSample>{`import { LiquidGlass } from "@/components/liquid-glass/liquid-glass"

export function GlassButton() {
  return (
    <LiquidGlass
      width={156}
      height={48}
      borderRadius={24}
      material="control"
      materialMode="dark"
    >
      <button type="button" style={{ color: "white" }}>Open project</button>
    </LiquidGlass>
  )
}`}</CodeSample>
        <p className="content-note">
          The outer shell blurs and saturates the background. Your button stays
          sharp and handles its own focus, keyboard events and clicks. Choose a
          foreground color that contrasts with the material in both themes.
        </p>
      </section>

      <section className="content-section">
        <h2>Refract a background</h2>
        <CodeSample>{`import { LiquidGlass } from "@/components/liquid-glass/liquid-glass"
import { LiquidGlassStage } from "@/components/liquid-glass/liquid-glass-stage"

export function GlassPreview() {
  return (
    <LiquidGlassStage
      style={{ display: "grid", placeItems: "center", height: 260 }}
      backdrop={
        <div style={{
          height: "100%",
          background: "repeating-linear-gradient(45deg, #3554a3 0 24px, #e5dafa 24px 48px)",
        }} />
      }
      settings={{ refDispersion: 4 }}
    >
      <LiquidGlass material="panel" borderRadius={32}>
        <span style={{ color: "white" }}>Parallax Glass</span>
      </LiquidGlass>
    </LiquidGlassStage>
  )
}`}</CodeSample>
        <p className="content-note">
          The stage sizes its backdrop to the space you give it. On browsers
          with the required HTML-in-Canvas and WebGL 2 APIs, look for a bend
          where the stripes cross the rounded edge. The CSS version softens
          the stripes and keeps their direction.
        </p>
      </section>

      <section className="content-section">
        <h2>Adjust the surface</h2>
        <div className="content-card-grid">
          <article>
            <h3>Size and shape</h3>
            <p>
              Set width and height in pixels or CSS units. The rim follows the
              measured shape, from a 48 px circle to a full-width panel.
            </p>
          </article>
          <article>
            <h3>Material</h3>
            <p>
              Start with control, navigation or panel. Override fill, tint
              and CSS blur on one surface without changing its neighbors.
            </p>
          </article>
          <article>
            <h3>Lighting</h3>
            <p>
              A soft highlight follows the pointer and brightens on press.
              Set <code>{"pointerHighlight={false}"}</code> for decorative glass.
            </p>
          </article>
          <article>
            <h3>Stage settings</h3>
            <p>
              Lenses in a stage share the same settings. Adjust thickness,
              dispersion and reflections once to update the whole group.
            </p>
          </article>
        </div>
      </section>

      <RelatedLinks current="/liquid-glass-react" />
    </ContentPage>
  );
}

export function LiquidGlassShadcnPage() {
  return (
    <ContentPage
      path="/liquid-glass-shadcn"
      eyebrow="shadcn Registry"
      intro="Choose a glass surface, an interactive control or a magnetic pointer. The shadcn CLI adds the source files and dependencies for your selection so you can edit them in your React project."
    >
      <GlassControls />
      <section className="content-section">
        <h2>Install the surface and stage</h2>
        <CodeSample>{installCommand}</CodeSample>
        <p className="content-note">
          Run this in a shadcn project. With npm, start the command with{" "}
          <code>npx shadcn@latest add</code>. The core item includes both{" "}
          <code>LiquidGlass</code> and <code>LiquidGlassStage</code> under{" "}
          <code>components/liquid-glass/</code>.
          {" "}<a href="/#installation">Preview the original compositions and copy a TSX example</a>
          {" "}for a card, fixed navigation or a scrolling page.
        </p>
      </section>

      <section className="content-section">
        <h2>Choose a registry item</h2>
        <div className="content-table-wrap">
          <table className="content-table">
            <thead><tr><th>Item</th><th>Use</th><th>Motion</th></tr></thead>
            <tbody>
              <tr><td><code>button</code></td><td>Action button or link with asChild</td><td>No</td></tr>
              <tr><td><code>icon-button</code></td><td>Named circular action</td><td>No</td></tr>
              <tr><td><code>switch</code></td><td>Toggle a setting</td><td>No</td></tr>
              <tr><td><code>slider</code></td><td>Adjust a value or range</td><td>No</td></tr>
              <tr><td><code>segmented-control</code></td><td>Drag or use arrow keys to select a segment</td><td>Yes</td></tr>
              <tr><td><code>tab-bar</code></td><td>Switch between linked panels</td><td>No</td></tr>
              <tr><td><code>liquid-glass</code></td><td>WebGL stage and CSS glass surface</td><td>No</td></tr>
              <tr><td><code>liquid-glass-icon-pill</code></td><td>Circular glass for an icon action</td><td>No</td></tr>
              <tr><td><code>liquid-glass-magnetic-pointer</code></td><td>Pull controls toward the native cursor</td><td>No</td></tr>
              <tr><td><code>liquid-glass-navigation</code></td><td>Drag a selection that stretches and snaps into place</td><td>Yes</td></tr>
              <tr><td><code>liquid-glass-capsule</code></td><td>Move and squeeze a free-floating surface</td><td>Yes</td></tr>
              <tr><td><code>liquid-glass-menu</code></td><td>Open a rounded glass popup menu</td><td>Yes</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="content-section">
        <h2>Install a complete control</h2>
        <CodeSample>{`pnpm dlx shadcn@latest add \\
  https://parallax-glass.vercel.app/r/liquid-glass-navigation.json`}</CodeSample>
        <p className="content-note">
          The navigation item includes the glass files it needs and declares
          the Motion dependency for dragging and spring animations. Connect its{" "}
          <code>value</code> and <code>onValueChange</code> to your own state.
        </p>
      </section>

      <section className="content-section content-prose">
        <h2>Updating an earlier install</h2>
        <p>
          Review local changes before replacing shared files. For refraction,
          put the controls inside <code>LiquidGlassStage</code> and pass it
          the scene as <code>backdrop</code>. Use the customizer to generate
          the stage settings and the material for each control.
        </p>
      </section>

      <RelatedLinks current="/liquid-glass-shadcn" />
    </ContentPage>
  );
}

export function HowLiquidGlassWorksPage() {
  return (
    <ContentPage
      path="/guides/how-liquid-glass-works"
      eyebrow="Technical guide"
      intro="Imagine a white stripe behind a glass button. CSS blur softens the stripe. WebGL refraction bends it along the rim, where you can also see colors reflected from just outside the button."
    >
      <section className="content-section content-prose">
        <h2>How the shell catches light</h2>
        <p>
          The CSS backdrop filter sits on the outer shell so it can sample
          what is behind a moving control. Blur softens detail and saturation
          restores color. Light and dark fills set the contrast for the label.
        </p>
        <p>
          Thin SVG paths trace the rounded edge. They brighten toward the
          light and taper along the sides. The same paths mask the fill so
          more background color comes through at the highlights. Two inset
          shadows add a broader glow inside the rim.
        </p>
      </section>

      <section className="content-section">
        <h2>How the WebGL stage works</h2>
        <ol className="content-steps">
          <li>Render the supplied backdrop once, with the React controls above it.</li>
          <li>Check for native HTML-in-Canvas drawing and WebGL 2 element uploads.</li>
          <li>Use the backdrop as a drawable and upload its pixels to a shared texture.</li>
          <li>Measure the visible glass controls and pass their positions, sizes, radii and theme colors to the shader.</li>
          <li>Compute refraction for all active lenses in one WebGL draw and switch their lighting to the shader.</li>
        </ol>
        <p className="content-note">
          A stage can light up to eight visible glass surfaces. Additional
          controls keep their CSS material. Labels and controls remain in
          the foreground DOM. The shader only samples the supplied backdrop.
        </p>
      </section>

      <section className="content-section">
        <h2>What happens at the rim</h2>
        <div className="content-card-grid">
          <article>
            <h3>Refraction</h3>
            <p>
              The shader measures distance to the rounded edge and uses
              Snell’s law to offset the sample. The bend is strongest at the
              outer lip and falls to zero across the bevel. When panes
              overlap, each bend changes where the ray meets the next pane.
            </p>
          </article>
          <article>
            <h3>Dispersion</h3>
            <p>
              Red and blue sample slightly different positions on either side
              of green. Setting dispersion to zero removes those extra samples.
            </p>
          </article>
          <article>
            <h3>Reflections</h3>
            <p>
              Bright details outside the glass reflect in a narrow band. The
              shader compares their light with the transmitted color so a
              uniform backdrop adds no reflection.
            </p>
          </article>
          <article>
            <h3>Edge smoothing</h3>
            <p>
              Eight samples per pixel near the rim help a thin stripe stay
              visible as the lens moves. The flat face takes one sample.
            </p>
          </article>
        </div>
      </section>

      <section className="content-section content-prose">
        <h2>Light follows the pointer</h2>
        <p>
          A press brightens the surface around the contact point. WebGL
          applies this light after the lens and reflections, keeping the
          highlight round even where the backdrop bends sharply. The CSS
          material uses a radial gradient for the same interaction.
        </p>
        <p>
          The WebGL lens adapts the optical equations from{" "}
          <a href="https://github.com/iyinchao/liquid-glass-studio">
            Charles Yin’s Liquid Glass Studio
          </a>{" "}
          under the MIT license.
        </p>
      </section>

      <section className="content-section content-prose">
        <h2>What changes when a lens moves?</h2>
        <p>
          The shader calculates the bend directly from each rounded outline
          and samples the shared backdrop at the resulting position. For a
          blur radius above one backing pixel, the stage prepares a Gaussian
          blur in separate passes. Dragging the lens over an unchanged scene
          reuses the cached blur.
        </p>
      </section>

      <RelatedLinks current="/guides/how-liquid-glass-works" />
    </ContentPage>
  );
}

export function BrowserSupportPage() {
  return (
    <ContentPage
      path="/browser-support"
      eyebrow="Compatibility"
      intro="For refraction, use Chromium 157+ with WebGL 2 and HTML-in-Canvas enabled. Safari and Firefox display CSS glass with blur, tint and pointer highlights."
    >
      <section className="content-section">
        <h2>Which renderer is active?</h2>
        <div className="content-table-wrap">
          <table className="content-table">
            <thead><tr><th>Setup</th><th>Browser support</th><th>Result</th></tr></thead>
            <tbody>
              <tr><td>Standalone surface</td><td>CSS backdrop filters for blur</td><td>Blur, saturation, tint, directional edges and pointer light</td></tr>
              <tr><td>Automatic stage</td><td>Native HTML-in-Canvas and WebGL 2 element uploads</td><td>Refraction, dispersion, reflections and shader lighting over the supplied backdrop</td></tr>
              <tr><td>Stage fallback</td><td>Safari, Firefox or a missing drawable API</td><td>CSS material with the original backdrop</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="content-section content-prose">
        <h2>Check the running stage</h2>
        <p>
          The stage checks for WebGL 2 and native drawing
          features including <code>moveBefore</code>, <code>requestPaint</code>,{" "}
          <code>updateElementGeometry</code> and <code>texElementSubImage2D</code>.
          Inspect <code>data-glass-renderer</code> on the stage or add a
          callback to a stage in a client component.
        </p>
        <CodeSample>{`<LiquidGlassStage
  backdrop={scene}
  onRendererChange={(mode) => console.log(mode)}
>
  <LiquidGlass material="control">Preview</LiquidGlass>
</LiquidGlassStage>`}</CodeSample>
        <p>
          The callback starts with <code>css</code> and reports <code>webgl</code>
          {" "}after the first successful draw. To
          compare the CSS material in the same browser, set{" "}
          <code>renderer="css"</code> on the stage. If the WebGL context is
          lost, the stage returns to CSS. Use <code>onRendererFallback</code> to
          detect when automatic refraction is unavailable.
        </p>
      </section>

      <section className="content-section content-prose">
        <h2>What stays in the document?</h2>
        <p>
          The stage draws the single backdrop passed to it. Controls, labels
          and their event handlers stay above it. The component never takes
          a screenshot of the surrounding page, clones the document or applies
          a filter to the page content behind the glass.
        </p>
        <p>
          Safari and Firefox use CSS blur, tint and highlights. In that mode
          straight lines keep their direction. Check light and dark material
          contrast against the backgrounds people will actually see.
        </p>
      </section>

      <section className="content-section content-prose">
        <h2>Test the edges and interaction</h2>
        <p>
          Drag the glass across narrow, high-contrast stripes. Check each of
          the four sides and the transitions around the corners. Then resize
          the window, focus the controls with the keyboard and press them to
          check that the highlights stay aligned.
        </p>
      </section>

      <RelatedLinks current="/browser-support" />
    </ContentPage>
  );
}

const questions = [
  {
    question: "Do I need WebGL to use Liquid Glass?",
    answer: (
      <>
        A standalone <code>LiquidGlass</code> surface uses CSS for blur, tint and
        highlights. For refraction and reflections, wrap it in <code>LiquidGlassStage</code>
        {" "}and supply a backdrop. The stage uses WebGL 2 on browsers with HTML-in-Canvas.
      </>
    ),
  },
  {
    question: "What can the glass refract?",
    answer: (
      <>
        Pass an image, a CSS gradient or a React element to the stage’s <code>backdrop</code>
        {" "}prop. All lenses in that stage share the same scene. Your text and controls
        stay sharp in the foreground.
      </>
    ),
  },
  {
    question: "Can I keep my existing buttons and links?",
    answer: (
      <>
        Yes. Wrap your button or link in <code>LiquidGlass</code>. It keeps its
        keyboard focus, click handlers and accessible name. Use the{" "}
        <a href="/customize">customizer</a> to match the glass to its corner radius.
      </>
    ),
  },
  {
    question: "Which components need Motion?",
    answer: (
      <>
        Navigation, Capsule and Morph Menu use Motion for dragging and transitions.
        The glass surface, Icon Pill and Magnetic Pointer work with React alone.
        The shadcn CLI installs the dependencies for your selection.
      </>
    ),
  },
];

export function HomeGuides() {
  return (
    <div className="home-guides" id="guides">
      <nav aria-labelledby="guides-heading">
        <h2 id="guides-heading">Guides</h2>
        {guides.map(([path, label]) => (
          <a key={path} href={path}>
            {label}
            <ArrowUpRight size={16} aria-hidden />
          </a>
        ))}
      </nav>
      <section className="home-faq" aria-labelledby="faq-heading">
        <h2 id="faq-heading">Frequently asked questions</h2>
        {questions.map(({ question, answer }) => (
          <details key={question}>
            <summary>
              {question}
              <Plus size={18} aria-hidden />
            </summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
    </div>
  );
}
