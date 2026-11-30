"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createClient } from "@/lib/supabase/client";
import {
  clearAllUserBrowserData,
  reconcileClientSessionOwner,
} from "@/lib/offline/sessionIsolation";
import { hydrateAllUserData, HydrationErrorType } from "@/lib/sync/hydration";

interface UserContextValue {
  userId: string;
  displayName: string;
  email: string | null;
  isHydrated: boolean;
  isHydrating: boolean;
  hydrationError: string | null;
  hydrationErrorType: HydrationErrorType | null;
  retryHydration: () => Promise<void>;
}

const UserContext = createContext<UserContextValue>({
  userId: "",
  displayName: "Athlete",
  email: null,
  isHydrated: false,
  isHydrating: false,
  hydrationError: null,
  hydrationErrorType: null,
  retryHydration: async () => {},
});

export function UserProvider({
  userId,
  displayName,
  email,
  children,
}: {
  userId: string;
  displayName?: string | null;
  email?: string | null;
  children: React.ReactNode;
}) {
  const [isolated, setIsolated] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const [isHydrating, setIsHydrating] = useState(false);
  const [hydrationError, setHydrationError] = useState<string | null>(null);
  const [hydrationErrorType, setHydrationErrorType] = useState<HydrationErrorType | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useLayoutEffect(() => {
    reconcileClientSessionOwner(userId);
    setIsolated(true);
  }, [userId]);

  const runHydration = useCallback(
    async (force = false) => {
      if (!userId) return;
      setIsHydrating(true);
      setHydrationError(null);
      setHydrationErrorType(null);

      const res = await hydrateAllUserData(userId, { force });
      if (!mountedRef.current) return;

      setIsHydrating(false);
      setIsHydrated(true);
      if (!res.success) {
        setHydrationError(res.error || "Unable to sync your latest data.");
        setHydrationErrorType(res.errorType || "unknown");
      }
    },
    [userId]
  );

  useEffect(() => {
    if (!userId) return;
    void runHydration(false);
  }, [userId, runHydration]);

  const retryHydration = useCallback(async () => {
    await runHydration(true);
  }, [runHydration]);

  useEffect(() => {
    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        clearAllUserBrowserData();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const resolvedName =
    displayName?.trim() || (email ? email.split("@")[0] : null) || "Athlete";

  return (
    <UserContext.Provider
      value={{
        userId,
        displayName: resolvedName,
        email: email ?? null,
        isHydrated,
        isHydrating,
        hydrationError,
        hydrationErrorType,
        retryHydration,
      }}
    >
      {isolated ? children : null}
    </UserContext.Provider>
  );
}

export function useDashboardUser() {
  return useContext(UserContext);
}
