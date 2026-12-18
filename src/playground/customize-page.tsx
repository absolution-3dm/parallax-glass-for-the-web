"use client";

import { lazy, Suspense, useEffect } from "react";
import { ChevronLeft } from "lucide-react";
import { LiquidGlass } from "../../registry/liquid-glass/liquid-glass";
import { IOSPointer } from "../../registry/liquid-glass/compositions/ios-pointer";
import { heroSecondarySurface } from "./data";
import { PageShell } from "./page-motion";
import { Link } from "./router";

// Keep Dial Kit and its styles out of the landing page download.
const CustomizeShowcase = lazy(() => import("./customize-showcase").then(module => ({
  default: module.CustomizeShowcase,
})));

function BackLink() {
  return (
    <LiquidGlass {...heroSecondarySurface} width={heroSecondarySurface.height}>
      <Link to="/" className="customizer-action" aria-label="Back to home">
        <ChevronLeft size={23} aria-hidden />
      </Link>
    </LiquidGlass>
  );
}

export function CustomizePage() {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("customize-page-active");
    return () => root.classList.remove("customize-page-active");
  }, []);

  return (
    <PageShell className="page-shell--customize">
      <IOSPointer />
      <main className="customize-page" id="top">
        <h1 className="sr-only">Liquid Glass Customizer</h1>
        <Suspense fallback={
          <div className="customizer-toolbar">
            <BackLink />
            <span role="status" className="sr-only">Loading glass controls…</span>
          </div>
        }>
          <CustomizeShowcase backLink={<BackLink />} />
        </Suspense>
      </main>
    </PageShell>
  );
}
