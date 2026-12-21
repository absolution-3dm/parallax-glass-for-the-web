"use client";

import { lazy, Suspense } from "react";
import { Analytics } from "@vercel/analytics/react";
import { LandingPage, SiteLayout } from "./landing";
import { InstallationPage } from "./landing/installation";
import { AutoGlassPage } from "./playground/auto-glass-page";
import { GlassSupport } from "./playground/glass-support";
import { CustomizePage } from "./playground/customize-page";
import { Router, useRouter } from "./playground/router";
import {
  BrowserSupportPage,
  GuidesPage,
  HowLiquidGlassWorksPage,
  LiquidGlassReactPage,
  LiquidGlassShadcnPage,
} from "./seo-pages";
import { useSeoHead } from "./seo-head";

const AdoptionPage = lazy(() => import("./adoption/adoption-page"));

function SitePage({ path }: { path: string }) {
  switch (path) {
    case "/adoption":
      return <Suspense fallback={<span role="status">Loading components…</span>}><AdoptionPage /></Suspense>;
    case "/customize":
      return <CustomizePage />;
    case "/liquid-glass-react":
      return <LiquidGlassReactPage />;
    case "/liquid-glass-shadcn":
      return <LiquidGlassShadcnPage />;
    case "/guides/how-liquid-glass-works":
      return <HowLiquidGlassWorksPage />;
    case "/browser-support":
      return <BrowserSupportPage />;
    case "/installation":
      return <SiteLayout><InstallationPage /></SiteLayout>;
    case "/guides":
      return <SiteLayout><GuidesPage /></SiteLayout>;
    default:
      return <SiteLayout><LandingPage /></SiteLayout>;
  }
}

function AppRoutes() {
  const { path } = useRouter();
  useSeoHead(path);

  // The standalone demo reports its active renderer directly.
  if (path === "/auto") return <AutoGlassPage />;
  return <GlassSupport><SitePage path={path} /></GlassSupport>;
}

export function App({ initialPath }: { initialPath?: string }) {
  return (
    <Router initialPath={initialPath}>
      <AppRoutes />
      <Analytics />
    </Router>
  );
}
