"use client";

import type { ComponentProps } from "react";
import { Tabs as Primitive } from "radix-ui";
import { ControlSurface, splitControlProps, type GlassControlProps } from "./control-surface";

export function GlassTabBar({ className = "", ...props }: ComponentProps<typeof Primitive.Root>) {
  return <Primitive.Root data-slot="tabs" className={`pg-tabs ${className}`.trim()} {...props} />;
}

export type GlassTabBarListProps = Omit<ComponentProps<typeof Primitive.List>, "asChild"> & GlassControlProps;

export function GlassTabBarList({
  className = "", children, ...rest
}: GlassTabBarListProps) {
  const { glass, props } = splitControlProps(rest);
  return (
    <Primitive.List
      data-slot="tabs-list"
      data-mode={glass.materialMode}
      data-glass-control=""
      className={`pg-tabs-list ${className}`.trim()}
      {...props}
    >
      <ControlSurface {...glass} material={glass.material ?? "navigation"} />
      {children}
    </Primitive.List>
  );
}

export function GlassTabBarTrigger({ className = "", ...props }: ComponentProps<typeof Primitive.Trigger>) {
  return <Primitive.Trigger data-slot="tabs-trigger" className={`pg-tabs-trigger ${className}`.trim()} {...props} />;
}

export function GlassTabBarContent(props: ComponentProps<typeof Primitive.Content>) {
  return <Primitive.Content data-slot="tabs-content" {...props} />;
}

export {
  GlassTabBar as Tabs, GlassTabBarList as TabsList,
  GlassTabBarTrigger as TabsTrigger, GlassTabBarContent as TabsContent,
};
