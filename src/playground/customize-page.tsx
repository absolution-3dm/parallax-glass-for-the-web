"use client";

import { lazy, Suspense, useEffect } from "react";
import { IOSPointer } from "../../registry/liquid-glass/compositions/ios-pointer";
import { Navigation } from "../landing/navigation";

// Keep Dial Kit and its styles out of the landing page download.
const CustomizeShowcase = lazy(() => import("./customize-showcase").then(module => ({
  default: module.CustomizeShowcase,
})));

export function CustomizePage() {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("customize-page-active");
    return () => root.classList.remove("customize-page-active");
  }, []);

  return (
    <div className="page-shell page-shell--customize">
      <IOSPointer />
      <Suspense fallback={
        <>
          <Navigation />
          <span role="status" className="sr-only">Loading glass controls…</span>
        </>
      }>
        <CustomizeShowcase />
      </Suspense>
    </div>
  );
}
