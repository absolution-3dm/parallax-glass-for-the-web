"use client";

import {
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { LiquidGlassStage } from "../../registry/liquid-glass/liquid-glass-stage";
import { cn } from "../lib/utils";
import { vercelImageSrcSet, vercelImageUrl } from "../lib/vercel-image";

const SHOWCASE_SCENE_SIZES = "(max-width: 640px) 90vw, 480px";

/** Keep the previous frame painted until the next scene is decoded. */
function ShowcaseScene({
  src,
  loading = "lazy",
}: {
  src: string;
  loading?: "lazy" | "eager";
}) {
  const [shown, setShown] = useState(src);

  useEffect(() => {
    if (src === shown) return;

    let cancelled = false;
    const probe = new Image();
    const srcSet = vercelImageSrcSet(src);
    probe.sizes = SHOWCASE_SCENE_SIZES;
    if (srcSet) probe.srcset = srcSet;
    const reveal = () => {
      if (!cancelled) setShown(src);
    };
    probe.onload = reveal;
    probe.onerror = reveal;
    probe.src = vercelImageUrl(src, 960);

    return () => {
      cancelled = true;
    };
  }, [src, shown]);

  return (
    <img
      className="showcase-card__scene"
      src={vercelImageUrl(shown, 960)}
      srcSet={vercelImageSrcSet(shown)}
      sizes={SHOWCASE_SCENE_SIZES}
      alt=""
      aria-hidden="true"
      loading={loading}
      decoding="async"
    />
  );
}

type ShowcaseCardProps = {
  /** Title shown at the top of the card. */
  title: string;
  background: string;
  fallbackTitle?: string;
  /** Centered object rendered in the card stage. */
  children: ReactNode;
  className?: string;
  stageClassName?: string;
  stageSettings?: ComponentProps<typeof LiquidGlassStage>["settings"];
  /** Remount only the stage (demos), not the scene image. */
  stageKey?: string | number;
  loading?: "lazy" | "eager";
} & Omit<ComponentProps<"article">, "title" | "children">;

export function ShowcaseCard({
  title,
  fallbackTitle,
  background,
  children,
  className,
  stageClassName,
  stageSettings,
  stageKey,
  loading = "lazy",
  ...props
}: ShowcaseCardProps) {
  const [active, setActive] = useState<"css" | "webgl">("css");
  return (
    <article className={cn("showcase-card", className)} {...props}>
      <LiquidGlassStage
        decorativeBackdrop
        settings={stageSettings}
        style={{ position: "absolute", inset: 0, padding: 22 }}
        onRendererChange={setActive}
        backdrop={
          <>
            <ShowcaseScene src={background} loading={loading} />
            <div className="showcase-card__veil" aria-hidden="true" />
          </>
        }
      >
        <div className="showcase-card__copy">
          <h3>{active === "css" ? fallbackTitle ?? title : title}</h3>
        </div>
        <div
          key={stageKey}
          className={cn("showcase-card__stage", stageClassName)}
        >
          {children}
        </div>
      </LiquidGlassStage>
    </article>
  );
}
