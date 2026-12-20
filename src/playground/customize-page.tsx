"use client";

import { lazy, Suspense, useEffect } from "react";
import { ChevronLeft } from "lucide-react";
import { IconButton } from "../../registry/liquid-glass/icon-button";
import { IOSPointer } from "../../registry/liquid-glass/compositions/ios-pointer";
import { secondaryMaterial } from "./data";
import { PageShell } from "./page-motion";
import { Link } from "./router";

// Keep Dial Kit and its styles out of the landing page download.
const CustomizeShowcase = lazy(() => import("./customize-showcase").then(module => ({
  default: module.CustomizeShowcase,
})));

function BackLink() {
  return (
    <IconButton asChild aria-label="Back to home" className="customizer-action"
      material={secondaryMaterial} reflectionWidth={2}>
      <Link to="/"><ChevronLeft size={23} aria-hidden /></Link>
    </IconButton>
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
      <Suspense fallback={
        <div className="customizer-toolbar">
          <BackLink />
          <span role="status" className="sr-only">Loading glass controls…</span>
        </div>
      }>
        <CustomizeShowcase backLink={<BackLink />} />
      </Suspense>
    </PageShell>
  );
}
