"use client";

import { useEffect, useRef, useState } from "react";
import { Aperture, ArrowDown, ArrowUp, Bookmark, Maximize2, Minimize2, Minus, Plus } from "lucide-react";
import { IconButton } from "../../registry/liquid-glass/icon-button";
import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import "./flow-journal.css";

type JournalProps = {
  material: "thin" | "regular" | "thick";
  materialMode: "light" | "dark";
  scene: number;
  count: number;
  large: boolean;
  header: boolean;
  footer: boolean;
  expand: () => void;
  expanded: boolean;
};

const entries = [
  ["Chroma", "Color", "Where one color ends and another begins.",
    "Hold a prism near the window and turn it slowly. A thin strip of white light spreads into a band of color. Trace the red edge across the wall, then look back at the violet. Even the smallest turn moves them apart."],
  ["Blue hour", "Atmosphere", "A study of the minutes between daylight and dark.",
    "We took a photograph every minute after sunset. The change seemed imperceptible from the shore. Back in the studio, the sky turned from cobalt to ink in just six frames."],
  ["Orbit", "Form", "A curve traced by the last sliver of light.",
    "With the lamp just behind the object, the center disappeared. A luminous crescent along the edge was enough to suggest the rest of the shape."],
  ["Afterglow", "Exposure", "What the eye holds onto after the lights go out.",
    "A small light crossed the room while the shutter stayed open. The photograph kept a continuous path. We could still make out every pause by the brightness of the line."],
  ["Contrast", "Pattern", "An experiment with rhythm in black and white.",
    "Move closer to a striped print and the individual lines resolve into view. Step far enough back and they merge into an even shade of gray."],
  ["Echo", "Reflection", "One light source, two different horizons.",
    "The first reflection came from the surface of the glass. The second came from the silvered back. Seen from a low angle, they looked like twin lines on the horizon."],
  ["Twilight", "Shadows", "Watching the shadows stretch across a hillside.",
    "Towards evening, a ridge beyond the lake cast its shadow across the water. For a moment the shoreline caught the last light while the lake had already gone dark."],
  ["Iris", "Optics", "How an opening changes the shape of a highlight.",
    "We cut a tiny triangle in a sheet of black paper and held it over the camera lens. Every distant point of light became a little triangle as we pulled the scene out of focus."],
];
const artwork = [0, 1, 2, 4, 3, 2, 1, 0];
const number = (n: number) => String(n).padStart(2, "0");

export function FlowJournal({
  material, materialMode, scene, count, large, header, footer, expand, expanded,
}: JournalProps) {
  const root = useRef<HTMLElement>(null);
  const stories = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [saved, setSaved] = useState<number[]>([]);
  const [open, setOpen] = useState<number[]>([]);
  const finish = { material, materialMode };
  const index = Math.min(active, count - 1);

  function offset(article: Element) {
    // Both rects belong to the same flow and receive the same paint transform.
    return article.getBoundingClientRect().top - stories.current!.firstElementChild!.getBoundingClientRect().top;
  }
  function goTo(i: number) {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const top = i === 0 ? 0 : offset(stories.current!.children[i]);
    root.current!.scrollTo({ top, behavior: reduced ? "instant" : "smooth" });
  }
  useEffect(() => {
    const journal = root.current!;
    const list = stories.current!;
    let starts: number[] = [];
    const update = () => {
      const marker = journal.scrollTop + journal.clientHeight * 0.4;
      let current = 0;
      while (current + 1 < starts.length && starts[current + 1] < marker) current++;
      setActive(current);
    };
    const measure = () => {
      starts = Array.from(list.children, offset);
      update();
    };
    measure();
    journal.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(journal);
    for (const entry of list.children) observer.observe(entry);
    return () => {
      journal.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [count]);
  const toggle = (items: number[], i: number) => items.includes(i) ? items.filter(n => n !== i) : [...items, i];

  return (
    <section className="ag-journal" aria-label="Field notes" ref={root} data-large={large}
      data-header={header} data-footer={footer} data-mode={materialMode} tabIndex={0}>
      {header && (
        <header className="aj-header">
          <LiquidGlass width={148} height={46} borderRadius={24} {...finish}>
            <button className="aj-brand" onClick={() => goTo(0)} aria-label="Back to cover">
              <Aperture size={21} />Field Notes
            </button>
          </LiquidGlass>
          <IconButton {...finish} aria-label="Save entry" aria-pressed={saved.includes(index)}
            onClick={() => setSaved(items => toggle(items, index))}>
            <Bookmark fill={saved.includes(index) ? "currentColor" : "none"} />
          </IconButton>
          <IconButton {...finish} aria-label={expanded ? "Exit full view" : "Full view"} onClick={expand}>
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </IconButton>
        </header>
      )}
      <div className="aj-stories" ref={stories}>
        {entries.slice(0, count).map(([title, topic, subtitle, text], i) => {
          const reading = open.includes(i);
          return (
            <article className="aj-entry" key={title}>
              <div className="aj-cover" data-art={i === 0 ? scene : artwork[i]}>
                <div className="aj-copy">
                  <div className="aj-topic">
                    <span>{number(i + 1)}</span><i />{topic}
                    {saved.includes(i) && <Bookmark size={14} fill="currentColor" aria-label="Saved" />}
                  </div>
                  <h2>{title}</h2>
                  <p>{subtitle}</p>
                  <button className="aj-read" aria-expanded={reading} onClick={() => setOpen(items => toggle(items, i))}>
                    {reading ? "Close note" : "Read note"}{reading ? <Minus size={16} /> : <Plus size={16} />}
                  </button>
                  {reading && <p className="aj-prose">{text}</p>}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {footer && (
        <footer className="aj-footer">
          <IconButton size="lg" aria-label="Previous entry" {...finish} onClick={() => goTo((index + count - 1) % count)}>
            <ArrowUp />
          </IconButton>
          <LiquidGlass width={148} height={48} borderRadius={24} {...finish}>
            <div className="aj-pages">
              <span>{number(index + 1)}</span>
              <div><i style={{ width: (index + 1) / count * 100 + "%" }} /></div>
              <span>{number(count)}</span>
            </div>
          </LiquidGlass>
          <IconButton size="lg" aria-label="Next entry" {...finish} onClick={() => goTo((index + 1) % count)}>
            <ArrowDown />
          </IconButton>
        </footer>
      )}
    </section>
  );
}
