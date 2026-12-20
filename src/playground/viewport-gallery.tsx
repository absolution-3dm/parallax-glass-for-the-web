"use client";

import { useState, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import "./viewport-gallery.css";

const collection = [
  {
    title: "Lucent",
    subject: "Refraction",
    caption: "A ribbon of light folds back on itself.",
    note: "I started with a single white line on a dark surface. At the tightest bend, the line almost meets its own reflection. That small gap became the center of the piece.",
    palette: ["#405ce1", "#65dcfc", "#f2d7ff", "#ff9a62", "#ed4469"],
  },
  {
    title: "Tahoe",
    subject: "Atmosphere",
    caption: "The last blue light over deep water.",
    note: "From the shore I could see three shades of blue. Farther out, the boundary between water and sky almost disappeared. I kept the brightest strip of blue where the horizon used to be.",
    palette: ["#11153f", "#2828be", "#3856e4", "#6195f9", "#b6def9"],
  },
  {
    title: "Orbit",
    subject: "Silhouette",
    caption: "Two arcs briefly share a horizon.",
    note: "The copper curve came first. I turned its reflection until the two tips touched, then cooled the upper half to bring out the seam between them.",
    palette: ["#283049", "#6299ce", "#d3e9f9", "#f6c195", "#aa6848"],
  },
  {
    title: "Stripes",
    subject: "Rhythm",
    caption: "A steady interval in black and white.",
    note: "Follow a single line from one side of the frame to the other. As it passes behind a curved surface, the straight path briefly bends and the spacing between lines changes.",
    palette: ["#191a21", "#424451", "#797b85", "#afb0b7", "#ffffff"],
  },
];

export function ViewportGallery({ scene, children }: { scene: number; children?: ReactNode }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <main className="av-gallery">
      {children}
      {collection.map((_, index) => {
        const id = (scene + index) % collection.length;
        const work = collection[id];
        const Title = index === 0 ? "h1" : "h2";
        const reading = open === id;
        return (
          <section className="av-chapter" key={work.title} data-artwork={id} aria-label={work.title}>
            <div className="av-label">
              <p className="av-figure">Fig. 0{index + 1} <i /> {work.subject}</p>
              <Title>{work.title}</Title>
              <p className="av-caption">{work.caption}</p>
              <button className="av-note" type="button" aria-expanded={reading}
                onClick={() => setOpen(reading ? null : id)}>
                {reading ? <Minus size={16} /> : <Plus size={16} />} Artist note
              </button>
              {reading && <p className="av-comment">{work.note}</p>}
            </div>
            <div className="av-palette" aria-hidden="true">
              {work.palette.map(color => <i key={color} style={{ backgroundColor: color }} />)}
            </div>
          </section>
        );
      })}
    </main>
  );
}
