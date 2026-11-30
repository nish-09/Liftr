"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { AlertTriangle, RefreshCw } from "lucide-react";
import Sidebar from "./Sidebar";
import Header from "./Header";
import MobileNav from "./MobileNav";
import ContextualPanel from "./ContextualPanel";
import FloatingRestTimer from "@/components/workout/FloatingRestTimer";
import WorkoutLifecycleManager from "@/components/workout/WorkoutLifecycleManager";
import { NavigationProvider, useAppNavigation } from "@/components/common/NavigationContext";
import { useDashboardUser } from "@/components/common/UserContext";

interface DashboardShellProps {
  userDisplayName?: string | null;
  userEmail?: string | null;
  children: React.ReactNode;
}

function DashboardShellInner({
  userDisplayName,
  userEmail,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [contextPanelOpen, setContextPanelOpen] = useState(false);
  const { isNavigating } = useAppNavigation();
  const { hydrationError, isHydrating, retryHydration } = useDashboardUser();

  return (
    <div className="min-h-screen w-full bg-[#EBCBF7] flex flex-col lg:flex-row">
      {/* Subtle top navigation progress indicator */}
      {isNavigating ? (
        <div
          aria-hidden="true"
          className="fixed top-0 left-0 right-0 z-[70] h-[3px] bg-[#E9FF91] overflow-hidden"
        >
          <div className="h-full w-2/5 bg-[#142746] animate-pulse" />
        </div>
      ) : null}

      {/* LEFT: Pastel Green Navigation Sidebar */}
      <Sidebar
        isMobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
      />

      {/* CENTRE: Fullscreen Pastel Pink Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen bg-[#EBCBF7]">
        <Header
          userDisplayName={userDisplayName}
          userEmail={userEmail}
          onOpenSidebar={() => setSidebarOpen(true)}
          onOpenContextPanel={() => setContextPanelOpen(true)}
        />

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-3.5 py-4 sm:p-6 lg:p-8 pb-28 lg:pb-8 min-w-0">
          {hydrationError ? (
            <div
              role="alert"
              className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-[#FFF3CD] border-[1.5px] border-[#142746] px-4 py-3 shadow-neo-sm"
            >
              <div className="flex items-start sm:items-center gap-2.5 text-[#142746]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
                <p className="text-xs font-medium">{hydrationError}</p>
              </div>
              <button
                type="button"
                onClick={() => void retryHydration()}
                disabled={isHydrating}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E9FF91] border-[1.5px] border-[#142746] px-3 py-1.5 text-xs font-heading font-bold text-[#142746] shadow-neo-sm hover:translate-y-[-1px] active:translate-y-0 transition-transform disabled:opacity-60 cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isHydrating ? "animate-spin" : ""}`} />
                {isHydrating ? "Retrying..." : "Retry"}
              </button>
            </div>
          ) : null}

          <div key={pathname} className="liftr-page-transition">
            {children}
          </div>
        </main>
      </div>

      {/* RIGHT: Contextual Pastel Green Information Panel */}
      <ContextualPanel
        isOpenMobile={contextPanelOpen}
        onCloseMobile={() => setContextPanelOpen(false)}
      />

      <WorkoutLifecycleManager />
      <FloatingRestTimer />
      <MobileNav />
    </div>
  );
}

export default function DashboardShell(props: DashboardShellProps) {
  return (
    <NavigationProvider>
      <DashboardShellInner {...props} />
    </NavigationProvider>
  );
}
