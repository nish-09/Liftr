"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";

interface NavigationContextValue {
  pendingHref: string | null;
  isNavigating: boolean;
  startNavigation: (href: string) => void;
  prefetchRoute: (href: string) => void;
}

const NavigationContext = createContext<NavigationContextValue>({
  pendingHref: null,
  isNavigating: false,
  startNavigation: () => {},
  prefetchRoute: () => {},
});

const CORE_PREFETCH_ROUTES = ["/overview", "/workouts", "/plans", "/exercises", "/nutrition"];

export function NavigationProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const prefetchedRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear pending indicator as soon as route commits
  useEffect(() => {
    setPendingHref(null);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [pathname]);

  // Gently prefetch core routes once initial shell settles
  useEffect(() => {
    const id = setTimeout(() => {
      CORE_PREFETCH_ROUTES.forEach((href) => {
        if (href !== pathname && !prefetchedRef.current.has(href)) {
          prefetchedRef.current.add(href);
          router.prefetch(href);
        }
      });
    }, 600);
    return () => clearTimeout(id);
  }, [pathname, router]);

  const startNavigation = useCallback(
    (href: string) => {
      if (!href || href === pathname) return;
      setPendingHref(href);

      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setPendingHref(null);
      }, 8000);
    },
    [pathname]
  );

  const prefetchRoute = useCallback(
    (href: string) => {
      if (!href || prefetchedRef.current.has(href)) return;
      prefetchedRef.current.add(href);
      router.prefetch(href);
    },
    [router]
  );

  return (
    <NavigationContext.Provider
      value={{
        pendingHref,
        isNavigating: pendingHref !== null && pendingHref !== pathname,
        startNavigation,
        prefetchRoute,
      }}
    >
      {children}
    </NavigationContext.Provider>
  );
}

export function useAppNavigation() {
  return useContext(NavigationContext);
}
