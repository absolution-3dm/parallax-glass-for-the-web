"use client";

import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { GlassShellBackdrop, type GlassShellBackdropProps } from "../glass-shell-backdrop";
import { useMorphMenu } from "./context";

type ButtonSize = number | { width: number; height: number };
type ContainerProps = Pick<GlassShellBackdropProps, "material" | "materialMode"> & {
  children: ReactNode;
  /** Override the built-in glass, or use null for a plain container. */
  backdrop?: ReactNode;
  buttonSize?: ButtonSize;
  menuWidth?: number;
  menuRadius?: number;
  buttonRadius?: number;
  /** Gap between the trigger and the open panel. */
  offset?: number;
  className?: string;
  style?: CSSProperties;
};

type Shells = {
  backdrop?: ReactNode;
  className?: string;
  triggerStyle: CSSProperties;
  panelStyle: CSSProperties;
};

const ShellsContext = createContext<Shells | null>(null);

export function useMenuShells() {
  const shells = useContext(ShellsContext);
  if (!shells) throw new Error("MorphMenu.Trigger and Content must be within MorphMenu.Container");
  return shells;
}

export function Container({
  children,
  material = "panel",
  materialMode,
  backdrop = <GlassShellBackdrop material={material} materialMode={materialMode} />,
  buttonSize = 48,
  menuWidth = 200,
  menuRadius = 24,
  buttonRadius,
  offset = 8,
  className = "",
  style,
}: ContainerProps) {
  const { direction, anchor, shellRef } = useMorphMenu();
  const { width, height } = typeof buttonSize === "number"
    ? { width: buttonSize, height: buttonSize }
    : buttonSize;
  const closedRadius = buttonRadius ?? Math.min(width, height) / 2;
  const gap = `calc(100% + ${offset}px)`;
  const vertical = direction === "top" || direction === "bottom";
  const panelPosition: CSSProperties = vertical
    ? {
        [direction === "bottom" ? "top" : "bottom"]: gap,
        left: anchor === "start" ? 0 : anchor === "center" ? "50%" : undefined,
        right: anchor === "end" ? 0 : undefined,
        translate: anchor === "center" ? "-50% 0" : undefined,
      }
    : {
        [direction === "right" ? "left" : "right"]: gap,
        top: "50%",
        translate: "0 -50%",
      };

  return (
    <div ref={shellRef} style={{ position: "relative", width, height }}>
      <ShellsContext.Provider value={{
        backdrop,
        className,
        triggerStyle: {
          position: "relative", width, height, borderRadius: closedRadius,
          overflow: "hidden", ...style,
        },
        panelStyle: {
          position: "absolute", width: menuWidth, borderRadius: menuRadius,
          overflow: "hidden", zIndex: 50, ...panelPosition, ...style,
        },
      }}>
        {children}
      </ShellsContext.Provider>
    </div>
  );
}
