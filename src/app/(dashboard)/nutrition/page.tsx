"use client";

import { useState, useMemo, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  UtensilsCrossed,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Droplets,
  Footprints,
  TrendingUp,
  LayoutGrid,
} from "lucide-react";
import { PageHeader, NeoButton } from "@/components/ui/DesignSystem";
import { useDashboardUser } from "@/components/common/UserContext";
import { usePreferencesStore } from "@/stores/usePreferencesStore";
import { useNutritionStore } from "@/stores/useNutritionStore";
import { getLocalDateString, shiftLocalDate } from "@/lib/nutrition/dates";
import NutritionOverviewTab from "@/components/nutrition/NutritionOverviewTab";
import FoodDiaryTab from "@/components/nutrition/FoodDiaryTab";
import WaterIntakeTab from "@/components/nutrition/WaterIntakeTab";
import ActivityStepsTab from "@/components/nutrition/ActivityStepsTab";
import NutritionHistoryTab from "@/components/nutrition/NutritionHistoryTab";
import FoodLogModal from "@/components/nutrition/FoodLogModal";
import { OverviewSkeleton } from "@/components/skeletons/DashboardSkeletons";

type NutritionTabId = "overview" | "diary" | "water" | "activity" | "history";

const TABS: { id: NutritionTabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Daily Overview", icon: LayoutGrid },
  { id: "diary", label: "Food Diary", icon: UtensilsCrossed },
  { id: "water", label: "Water Intake", icon: Droplets },
  { id: "activity", label: "Activity & Steps", icon: Footprints },
  { id: "history", label: "History & Analytics", icon: TrendingUp },
];

function NutritionPageContent() {
  const searchParams = useSearchParams();
  const { isHydrated, isHydrating } = useDashboardUser();
  const timeZone = usePreferencesStore((s) => s.preferences.timeZone);
  const { mealLogs, selectedDate, setSelectedDate } = useNutritionStore();

  const todayStr = useMemo(() => getLocalDateString(new Date(), timeZone), [timeZone]);
  const [activeTab, setActiveTab] = useState<NutritionTabId>("overview");
  const [quickAddModalOpen, setQuickAddModalOpen] = useState(false);

  // Respect URL query ?tab=... when jumping from Overview cards
  useEffect(() => {
    const qp = searchParams?.get("tab") as NutritionTabId | null;
    if (qp && TABS.some((t) => t.id === qp)) {
      setActiveTab(qp);
    }
  }, [searchParams]);

  // Keep selectedDate valid & initialized to user's local timezone today
  const activeDate = selectedDate || todayStr;

  if (isHydrating && !isHydrated && mealLogs.length === 0) {
    return <OverviewSkeleton />;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Nutrition & Daily Activity"
        subtitle="Track calories, macros, water intake, steps, and movement."
        actions={
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedDate(shiftLocalDate(activeDate, -1))}
              className="min-w-[40px] min-h-[40px] rounded-xl bg-white border-[1.5px] border-[#142746] flex items-center justify-center hover:bg-[#E9FF91] cursor-pointer"
              aria-label="Previous day"
            >
              <ChevronLeft className="w-4 h-4 text-[#142746]" />
            </button>

            <div className="relative flex items-center">
              <Calendar className="w-3.5 h-3.5 text-[#142746] absolute left-2.5 pointer-events-none" />
              <input
                type="date"
                value={activeDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                aria-label="Select date"
                className="min-h-[40px] pl-8 pr-2.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-xs font-mono font-bold text-[#142746]"
              />
            </div>

            <button
              type="button"
              onClick={() => setSelectedDate(shiftLocalDate(activeDate, 1))}
              className="min-w-[40px] min-h-[40px] rounded-xl bg-white border-[1.5px] border-[#142746] flex items-center justify-center hover:bg-[#E9FF91] cursor-pointer"
              aria-label="Next day"
            >
              <ChevronRight className="w-4 h-4 text-[#142746]" />
            </button>

            {activeDate !== todayStr && (
              <NeoButton
                type="button"
                size="sm"
                variant="lime"
                onClick={() => setSelectedDate(todayStr)}
              >
                Today
              </NeoButton>
            )}
          </div>
        }
      />

      {/* Segmented Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => {
          const Icon = t.icon;
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`shrink-0 min-h-[42px] px-3.5 py-2 rounded-xl border-[1.5px] text-xs font-heading font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                isActive
                  ? "bg-[#E9FF91] border-[#142746] text-[#142746] shadow-neo-sm"
                  : "bg-white border-[#142746]/30 text-[#142746]/80 hover:border-[#142746]"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      {activeTab === "overview" && (
        <NutritionOverviewTab
          selectedDate={activeDate}
          onJumpToTab={setActiveTab}
          onQuickAddFood={() => setQuickAddModalOpen(true)}
        />
      )}
      {activeTab === "diary" && <FoodDiaryTab selectedDate={activeDate} />}
      {activeTab === "water" && <WaterIntakeTab selectedDate={activeDate} />}
      {activeTab === "activity" && <ActivityStepsTab selectedDate={activeDate} />}
      {activeTab === "history" && <NutritionHistoryTab selectedDate={activeDate} />}

      {quickAddModalOpen && (
        <FoodLogModal
          logDate={activeDate}
          initialMealType="breakfast"
          onClose={() => setQuickAddModalOpen(false)}
        />
      )}
    </div>
  );
}

export default function NutritionPage() {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <NutritionPageContent />
    </Suspense>
  );
}
