"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";

type NavigateOptions = {
  replace?: boolean;
};

type RouterContextValue = {
  path: string;
  navigate: (to: string, options?: NavigateOptions) => void;
};

const RouterContext = createContext<RouterContextValue | null>(null);

function normalizePath(pathname: string) {
  if (!pathname || pathname === "/") return "/";
  return pathname.replace(/\/+$/, "") || "/";
}

export function Router({
  children,
  initialPath,
}: {
  children: ReactNode;
  initialPath?: string;
}) {
  const [path, setPath] = useState(() =>
    normalizePath(
      initialPath ?? (typeof window === "undefined" ? "/" : window.location.pathname),
    ),
  );

  useEffect(() => {
    const onPopState = () => {
      const { pathname, search, hash } = window.location;
      // Old bookmarks pointed into the long homepage.
      if (pathname === "/" && ["#installation", "#components", "#guides"].includes(hash)) {
        const next = hash === "#guides" ? "/guides" : "/installation";
        window.history.replaceState(window.history.state, "", next + search);
        window.scrollTo({ top: 0, behavior: "instant" });
      }
      setPath(normalizePath(window.location.pathname));
    };
    onPopState();
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback((to: string, options?: NavigateOptions) => {
    const next = normalizePath(to);
    if (options?.replace) {
      window.history.replaceState({}, "", next);
    } else if (normalizePath(window.location.pathname) !== next || window.location.hash) {
      window.history.pushState({}, "", next);
    }
    setPath(next);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const value = useMemo(() => ({ path, navigate }), [path, navigate]);

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useRouter() {
  const context = useContext(RouterContext);
  if (!context) {
    throw new Error("useRouter must be used within Router");
  }
  return context;
}

export function Link({ to, onClick, ...props }: Omit<ComponentProps<"a">, "href"> & { to: string }) {
  const { navigate } = useRouter();

  return (
    <a
      href={to}
      {...props}
      onClick={(event) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          (props.target && props.target !== "_self") ||
          event.button !== 0 ||
          event.metaKey ||
          event.altKey ||
          event.ctrlKey ||
          event.shiftKey
        ) {
          return;
        }
        event.preventDefault();
        navigate(to);
      }}
    />
  );
}
