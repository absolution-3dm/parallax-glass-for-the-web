"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { GlassSegmentedControl } from "../../registry/liquid-glass/compositions/glass-segmented-control";
import { topNavigationItems } from "./data";
import { Appear, AppearItem } from "./page-motion";
import { SiteMobileNav } from "./site-mobile-nav";

function visibleSection() {
  if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1) {
    return topNavigationItems[topNavigationItems.length - 1].value;
  }
  const line = Math.max(90, window.innerHeight * 0.3);
  let value = topNavigationItems[0].value;
  for (const item of topNavigationItems) {
    const section = document.getElementById(item.value);
    if (section && section.getBoundingClientRect().top <= line) value = item.value;
  }
  return value;
}

function handleNavigationKeys(event: KeyboardEvent<HTMLDivElement>) {
  if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
  const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLAnchorElement>('[role="tab"]'));
  const index = tabs.findIndex(tab => tab === event.target);
  if (index === -1) return;
  let next = index;
  switch (event.key) {
    case "ArrowLeft": next = (index - 1 + tabs.length) % tabs.length; break;
    case "ArrowRight": next = (index + 1) % tabs.length; break;
    case "Home": next = 0; break;
    case "End": next = tabs.length - 1; break;
    case " ": break;
    default: return;
  }
  event.preventDefault();
  tabs[next].focus({ preventScroll: true });
  tabs[next].click();
}

export function SiteNavigation({ menuOpen, onMenuOpenChange }: {
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
}) {
  const [activeValue, setActiveValue] = useState(topNavigationItems[0].value);
  const settling = useRef(0);

  // Keep the chip on its destination while smooth scrolling past other
  // sections. Recheck on rest, including when the user interrupts the scroll.
  function settle() {
    window.clearTimeout(settling.current);
    settling.current = window.setTimeout(() => {
      settling.current = 0;
      setActiveValue(visibleSection());
    }, 120);
  }

  useEffect(() => {
    let frame = 0;
    function sync() {
      frame = 0;
      if (settling.current) settle();
      else setActiveValue(visibleSection());
    }
    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(sync);
    }
    // A direct link can arrive before the client has mounted its target.
    const id = window.location.hash.slice(1);
    if (id && window.scrollY === 0) {
      document.getElementById(id)?.scrollIntoView({ behavior: "instant" });
    }
    sync();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(settling.current);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  function navigate(value: string) {
    const section = document.getElementById(value);
    if (!section) return;
    setActiveValue(value);
    settle();
    const hash = `#${value}`;
    if (window.location.hash !== hash) window.history.pushState(null, "", hash);
    const margin = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
    window.scrollTo({ top: window.scrollY + section.getBoundingClientRect().top - margin });
  }

  return (
    <header className="site-navigation">
      <Appear className="site-navigation__appear">
        <AppearItem>
          <a href="#menu" className="site-brand">Parallax Glass</a>
        </AppearItem>
        <AppearItem
          className="site-nav-links"
          role="navigation"
          aria-label="Primary"
          onKeyDown={handleNavigationKeys}
        >
          <GlassSegmentedControl
            items={topNavigationItems.map(item => ({
              ...item,
              itemProps: {
                "aria-controls": item.value,
                "aria-current": item.value === activeValue ? "location" : undefined,
                tabIndex: item.value === activeValue ? 0 : -1,
              },
            }))}
            value={activeValue}
            onValueChange={navigate}
            itemWidth={112}
            itemHeight={38}
            radialExpansion={11}
            itemClassName="site-nav-link"
          />
        </AppearItem>
        <AppearItem className="site-nav-mobile">
          <SiteMobileNav
            activeValue={activeValue}
            onNavigate={navigate}
            open={menuOpen}
            onOpenChange={onMenuOpenChange}
          />
        </AppearItem>
      </Appear>
    </header>
  );
}
