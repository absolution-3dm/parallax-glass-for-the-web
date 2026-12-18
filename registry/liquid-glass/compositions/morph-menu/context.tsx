"use client";

import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  useCallback,
  type ReactNode,
  type RefObject,
} from "react";
import type { Anchor, Direction } from "./offsets";

export type MorphAnimationConfig = {
  triggerBlur: number;
  contentBlur: number;
  contentDelay: number;
};

export type MorphMenuContextValue = {
  open: boolean;
  setOpen: (open: boolean) => void;
  direction: Direction;
  anchor: Anchor;
  visualDuration: number;
  bounce: number;
  animationConfig: MorphAnimationConfig;
  shellRef: RefObject<HTMLDivElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  isOpenAnimationCompleteRef: RefObject<boolean>;
  /** Legacy transition state retained for consumers of the context. */
  morphing: boolean;
  setMorphing: (morphing: boolean) => void;
};

const MorphMenuContext = createContext<MorphMenuContextValue | null>(null);

export function useMorphMenu() {
  const ctx = useContext(MorphMenuContext);
  if (!ctx) {
    throw new Error("MorphMenu components must be used within MorphMenu.Root");
  }
  return ctx;
}

/** Optional — GlassShellBackdrop uses this when nested in a MorphMenu. */
export function useMorphMenuOptional() {
  return useContext(MorphMenuContext);
}

const defaultAnimationConfig: MorphAnimationConfig = {
  triggerBlur: 8,
  contentBlur: 10,
  contentDelay: 0,
};

type ProviderProps = {
  children: ReactNode;
  open: boolean;
  setOpen: (open: boolean) => void;
  direction: Direction;
  anchor: Anchor;
  visualDuration: number;
  bounce: number;
  animationConfig?: Partial<MorphAnimationConfig>;
};

export function MorphMenuProvider({
  children,
  open,
  setOpen,
  direction,
  anchor,
  visualDuration,
  bounce,
  animationConfig: animationConfigProp,
}: ProviderProps) {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const isOpenAnimationCompleteRef = useRef(false);
  const [morphing, setMorphing] = useState(false);

  const requestOpen = useCallback(
    (next: boolean) => {
      if (next === open) return;
      setOpen(next);
    },
    [open, setOpen],
  );

  const animationConfig = useMemo(
    () => ({ ...defaultAnimationConfig, ...animationConfigProp }),
    [animationConfigProp],
  );

  const value = useMemo<MorphMenuContextValue>(
    () => ({
      open,
      setOpen: requestOpen,
      direction,
      anchor,
      visualDuration,
      bounce,
      animationConfig,
      shellRef,
      contentRef,
      isOpenAnimationCompleteRef,
      morphing,
      setMorphing,
    }),
    [
      open,
      requestOpen,
      direction,
      anchor,
      visualDuration,
      bounce,
      animationConfig,
      morphing,
    ],
  );

  return <MorphMenuContext.Provider value={value}>{children}</MorphMenuContext.Provider>;
}

