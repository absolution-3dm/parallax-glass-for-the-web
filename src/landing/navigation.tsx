"use client";

import { useEffect, useState } from "react";
import { SegmentedControl } from "../../registry/liquid-glass/segmented-control";
import { topNavigationItems } from "../playground/data";
import { SiteMobileNav } from "../playground/site-mobile-nav";

const tabs = topNavigationItems.map(item => ({
  ...item, itemProps: { "aria-controls": item.value },
}));

export function Navigation() {
  const [current, setCurrent] = useState(tabs[0].value);

  useEffect(() => {
    const targets = tabs.map(tab => document.getElementById(tab.value)!);
    // Recalculate section boundaries when text wraps or an example expands.
    // Scrolling only needs a comparison with the current document position.
    let offsets: number[] = [];
    let bottom = 0;
    let selected = -1;
    function select() {
      const position = window.scrollY;
      const index = position >= bottom - 1 ? tabs.length - 1 :
        offsets.reduce((last, top, i) => top <= position ? i : last, 0);
      if (selected !== index) {
        selected = index;
        setCurrent(tabs[index].value);
      }
    }
    function measure() {
      offsets = targets.map(section => section.getBoundingClientRect().top + scrollY - innerHeight * 0.3);
      bottom = document.documentElement.scrollHeight - innerHeight;
      select();
    }
    const initial = document.getElementById(location.hash.slice(1));
    if (initial && !scrollY) initial.scrollIntoView({ behavior: "instant" });
    const resize = new ResizeObserver(measure);
    for (const target of targets) resize.observe(target);
    measure();
    window.addEventListener("scroll", select, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      resize.disconnect();
      window.removeEventListener("scroll", select);
      window.removeEventListener("resize", measure);
    };
  }, []);

  function goTo(id: string) {
    const target = document.getElementById(id);
    if (!target) return;
    if (location.hash !== "#" + id) history.pushState(null, "", "#" + id);
    target.scrollIntoView({ block: "start" });
  }

  return (
    <header className="landing-nav">
      <a className="site-brand" href="#menu">Parallax Glass</a>
      <div className="landing-tabs">
        <SegmentedControl
          items={tabs}
          value={current}
          onValueChange={goTo}
          itemWidth={112}
          itemHeight={38}
          radialExpansion={11}
          itemClassName="landing-tab"
          aria-label="Primary"
        />
      </div>
      <div className="landing-mobile"><SiteMobileNav activeValue={current} onNavigate={goTo} /></div>
    </header>
  );
}
