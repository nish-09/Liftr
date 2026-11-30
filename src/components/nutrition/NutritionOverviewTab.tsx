"use client";

import { useMemo, useState } from "react";
import {
  Flame,
  Droplets,
  Footprints,
  Target,
  Activity,
  Plus,
  Dumbbell,
  AlertCircle,
} from "lucide-react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import {
  NEO_TOOLTIP_STYLE,
  CHART_GRID_COLOR,
  CHART_AXIS_COLOR,
} from "@/components/charts/chartStyles";
import { NeoButton, PastelBadge, PastelCard } from "@/components/ui/DesignSystem";
import { useNutritionStore } from "@/stores/useNutritionStore";
import { useWaterStore } from "@/stores/useWaterStore";
import { useActivityStore } from "@/stores/useActivityStore";
import { useHistoryStore } from "@/stores/useHistoryStore";
import { useBodyStore } from "@/stores/useBodyStore";
import { sumMealItemsNutrition } from "@/lib/nutrition/units";
import { estimateDailyStepMetrics, summarizeDailyEnergy } from "@/lib/nutrition/activity";
import { formatDuration } from "@/lib/utils";
import NutritionTargetsModal from "./NutritionTargetsModal";

interface NutritionOverviewTabProps {
  selectedDate: string;
  onJumpToTab: (tab: "overview" | "diary" | "water" | "activity" | "history") => void;
  onQuickAddFood: () => void;
}

export default function NutritionOverviewTab({
  selectedDate,
  onJumpToTab,
  onQuickAddFood,
}: NutritionOverviewTabProps) {
  const { mealLogs, targets } = useNutritionStore();
  const { waterLogs, dailyTargetMl, addWaterLog } = useWaterStore();
  const { stepLogs, activityLogs, defaultStepTarget } = useActivityStore();
  const { sessions } = useHistoryStore();
  const { weightLogs, userBodyProfile } = useBodyStore();

  const [showTargetsModal, setShowTargetsModal] = useState(false);

  const latestWeightKg = useMemo(() => {
    if (weightLogs.length > 0) {
      const w = weightLogs[0];
      return w.unit === "lb" ? w.weight / 2.20462 : w.weight;
    }
    return userBodyProfile.startingWeight || null;
  }, [weightLogs, userBodyProfile.startingWeight]);

  const mealsForDate = useMemo(
    () => mealLogs.filter((m) => m.logDate === selectedDate),
    [mealLogs, selectedDate]
  );
  const nutritionTotals = useMemo(
    () => sumMealItemsNutrition(mealsForDate),
    [mealsForDate]
  );

  const waterMl = useMemo(
    () =>
      waterLogs
        .filter((w) => w.logDate === selectedDate)
        .reduce((sum, w) => sum + w.amountMl, 0),
    [waterLogs, selectedDate]
  );

  const stepLogForDate = useMemo(
    () => stepLogs.find((s) => s.logDate === selectedDate) || null,
    [stepLogs, selectedDate]
  );
  const activitiesForDate = useMemo(
    () => activityLogs.filter((a) => a.activityDate === selectedDate),
    [activityLogs, selectedDate]
  );
  const completedWorkoutsForDate = useMemo(
    () =>
      sessions.filter(
        (s) =>
          s.status === "completed" &&
          (s.completedAt || s.startedAt).slice(0, 10) === selectedDate
      ),
    [sessions, selectedDate]
  );

  const energySummary = useMemo(
    () =>
      summarizeDailyEnergy({
        logDate: selectedDate,
        mealsForDate,
        stepLogForDate,
        defaultStepTarget,
        activitiesForDate,
        completedWorkoutsForDate,
        nutritionTarget: targets,
        bodyWeightKg: latestWeightKg,
      }),
    [
      selectedDate,
      mealsForDate,
      stepLogForDate,
      defaultStepTarget,
      activitiesForDate,
      completedWorkoutsForDate,
      targets,
      latestWeightKg,
    ]
  );

  const stepMetrics = useMemo(
    () => estimateDailyStepMetrics(energySummary.authoritativeDailySteps, latestWeightKg),
    [energySummary.authoritativeDailySteps, latestWeightKg]
  );

  const calPct = Math.min(
    100,
    Math.round(
      (nutritionTotals.calories / Math.max(1, targets.dailyCalories)) * 100
    )
  );
  const waterPct = Math.min(
    100,
    Math.round((waterMl / Math.max(1, dailyTargetMl)) * 100)
  );
  const stepPct = Math.min(
    100,
    Math.round(
      (energySummary.authoritativeDailySteps / Math.max(1, energySummary.stepTarget)) * 100
    )
  );

  const macroRows = [
    {
      label: "Protein",
      consumed: nutritionTotals.protein,
      target: targets.proteinTarget,
      remaining: Math.max(0, Math.round((targets.proteinTarget - nutritionTotals.protein) * 10) / 10),
      pct: Math.round((nutritionTotals.protein / Math.max(1, targets.proteinTarget)) * 100),
      barColor: "#142746",
      bgTone: "#BDF7B6",
    },
    {
      label: "Carbs",
      consumed: nutritionTotals.carbohydrates,
      target: targets.carbsTarget,
      remaining: Math.max(0, Math.round((targets.carbsTarget - nutritionTotals.carbohydrates) * 10) / 10),
      pct: Math.round((nutritionTotals.carbohydrates / Math.max(1, targets.carbsTarget)) * 100),
      barColor: "#142746",
      bgTone: "#F2FA91",
    },
    {
      label: "Fat",
      consumed: nutritionTotals.fat,
      target: targets.fatTarget,
      remaining: Math.max(0, Math.round((targets.fatTarget - nutritionTotals.fat) * 10) / 10),
      pct: Math.round((nutritionTotals.fat / Math.max(1, targets.fatTarget)) * 100),
      barColor: "#142746",
      bgTone: "#F8C3B5",
    },
    {
      label: "Fibre",
      consumed: nutritionTotals.fibre,
      target: targets.fibreTarget,
      remaining: Math.max(0, Math.round((targets.fibreTarget - nutritionTotals.fibre) * 10) / 10),
      pct: Math.round((nutritionTotals.fibre / Math.max(1, targets.fibreTarget)) * 100),
      barColor: "#142746",
      bgTone: "#EBCBF7",
    },
  ];

  const macroCalorieSplit = useMemo(() => {
    const pCal = Math.round(nutritionTotals.protein * 4);
    const cCal = Math.round(nutritionTotals.carbohydrates * 4);
    const fCal = Math.round(nutritionTotals.fat * 9);
    const total = pCal + cCal + fCal;
    if (total <= 0) return [];
    return [
      { name: "Protein (kcal)", value: pCal, color: "#BDF7B6" },
      { name: "Carbs (kcal)", value: cCal, color: "#F2FA91" },
      { name: "Fat (kcal)", value: fCal, color: "#F8C3B5" },
    ];
  }, [nutritionTotals]);

  const macroCompareChart = macroRows.slice(0, 3).map((m) => ({
    macro: m.label,
    Consumed: Math.round(m.consumed),
    Target: Math.round(m.target),
  }));

  return (
    <div className="space-y-6">
      {/* Main Calorie & Macro Summary Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Daily Calories Card */}
        <PastelCard tone="white" className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#8993A5] uppercase tracking-wider">
                  Daily Calories
                </span>
                {targets.isEstimated && (
                  <PastelBadge tone="yellow">Estimate Target</PastelBadge>
                )}
              </div>
              <div className="mt-1 flex items-baseline gap-2 flex-wrap">
                <span className="font-heading font-extrabold text-3xl sm:text-4xl text-[#142746] stat-number">
                  {Math.round(nutritionTotals.calories).toLocaleString()}
                </span>
                <span className="text-sm font-bold text-[#8993A5]">
                  / {Math.round(targets.dailyCalories).toLocaleString()} kcal
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowTargetsModal(true)}
              className="min-h-[38px] px-3 rounded-xl bg-[#E9FF91] border-[1.5px] border-[#142746] text-xs font-heading font-bold text-[#142746] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Target className="w-3.5 h-3.5" /> Targets
            </button>
          </div>

          <div className="space-y-2">
            <div className="w-full h-4 rounded-full bg-[#FAF9FD] border-[1.5px] border-[#142746] overflow-hidden">
              <div
                className="h-full bg-[#E9FF91] border-r border-[#142746] transition-all duration-300"
                style={{ width: `${calPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-xs font-bold text-[#142746]">
              <span>{calPct}% of daily goal</span>
              <span
                className={
                  energySummary.remainingCalories < 0 ? "text-[#b91c1c]" : "text-[#142746]"
                }
              >
                {energySummary.remainingCalories >= 0
                  ? `${Math.round(energySummary.remainingCalories).toLocaleString()} kcal remaining`
                  : `${Math.abs(Math.round(energySummary.remainingCalories)).toLocaleString()} kcal over target`}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <NeoButton size="sm" variant="primary" onClick={onQuickAddFood}>
              <Plus className="w-3.5 h-3.5" /> Log Food
            </NeoButton>
            <NeoButton
              size="sm"
              variant="secondary"
              onClick={() => onJumpToTab("diary")}
            >
              Open Diary
            </NeoButton>
          </div>
        </PastelCard>

        {/* Macro Progress Grid */}
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {macroRows.map((m) => (
            <PastelCard key={m.label} tone="white" className="p-4 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-heading font-extrabold text-[#142746]">
                  {m.label}
                </span>
                <span
                  className="px-2 py-0.5 rounded-lg border border-[#142746] text-[11px] font-bold text-[#142746]"
                  style={{ backgroundColor: m.bgTone }}
                >
                  {m.pct}%
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <div className="font-heading font-extrabold text-xl text-[#142746] stat-number">
                  {Math.round(m.consumed * 10) / 10}g{" "}
                  <span className="text-xs font-bold text-[#8993A5]">
                    / {Math.round(m.target)}g
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-[#8993A5]">
                  {m.remaining}g left
                </span>
              </div>

              <div className="w-full h-2.5 rounded-full bg-[#FAF9FD] border border-[#142746] overflow-hidden">
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, m.pct)}%`,
                    backgroundColor: m.bgTone,
                  }}
                />
              </div>
            </PastelCard>
          ))}
        </div>
      </div>

      {/* Macro Breakdown Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <PastelCard tone="white" className="lg:col-span-5 p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#142746]/10 pb-2.5">
            <h3 className="font-heading font-extrabold text-sm sm:text-base text-[#142746]">
              Calorie Split by Macro
            </h3>
            <span className="text-[11px] font-bold text-[#8993A5]">P / C / F</span>
          </div>

          <div className="h-[200px] w-full min-w-0">
            {macroCalorieSplit.length === 0 ? (
              <div className="h-full rounded-xl bg-[#FAF9FD] border border-dashed border-[#142746]/25 flex flex-col items-center justify-center text-center p-4 gap-2">
                <p className="text-xs font-semibold text-[#8993A5]">
                  Log meals on {selectedDate} to see your macro split.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={macroCalorieSplit}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={75}
                    stroke="#142746"
                    strokeWidth={1.5}
                  >
                    {macroCalorieSplit.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={NEO_TOOLTIP_STYLE} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          {macroCalorieSplit.length > 0 && (
            <div className="flex items-center justify-center gap-3 flex-wrap text-[11px] font-bold text-[#142746]">
              {macroCalorieSplit.map((item) => (
                <span key={item.name} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-sm border border-[#142746]"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.name.replace(" (kcal)", "")}: {item.value} kcal
                </span>
              ))}
            </div>
          )}
        </PastelCard>

        <PastelCard tone="white" className="lg:col-span-7 p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#142746]/10 pb-2.5">
            <h3 className="font-heading font-extrabold text-sm sm:text-base text-[#142746]">
              Actual vs Target Grams
            </h3>
            <span className="text-[11px] font-bold text-[#8993A5]">Today&apos;s Progress</span>
          </div>

          <div className="h-[220px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={macroCompareChart} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                <XAxis dataKey="macro" stroke={CHART_AXIS_COLOR} fontSize={11} />
                <YAxis stroke={CHART_AXIS_COLOR} fontSize={11} width={40} />
                <Tooltip contentStyle={NEO_TOOLTIP_STYLE} />
                <Bar
                  dataKey="Consumed"
                  fill="#BDF7B6"
                  stroke="#142746"
                  strokeWidth={1.5}
                  radius={[6, 6, 0, 0]}
                />
                <Bar
                  dataKey="Target"
                  fill="#EBCBF7"
                  stroke="#142746"
                  strokeWidth={1.5}
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </PastelCard>
      </div>

      {/* Bottom Bento: Water Quick-Widget + Steps Quick-Widget + Unified Daily Energy Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {/* Hydration Snapshot */}
        <PastelCard tone="green" className="p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#142746] flex items-center gap-1.5">
              <Droplets className="w-4 h-4" /> Water Intake
            </span>
            <button
              type="button"
              onClick={() => onJumpToTab("water")}
              className="text-xs font-bold text-[#142746] underline cursor-pointer"
            >
              Details →
            </button>
          </div>

          <div>
            <div className="font-heading font-extrabold text-2xl text-[#142746] stat-number">
              {waterMl.toLocaleString()}{" "}
              <span className="text-sm font-bold text-[#142746]/70">
                / {dailyTargetMl.toLocaleString()} ml
              </span>
            </div>
            <p className="text-[11px] font-semibold text-[#142746]/75 mt-0.5">
              {Math.max(0, dailyTargetMl - waterMl).toLocaleString()} ml remaining ({waterPct}%)
            </p>
          </div>

          <div className="w-full h-2.5 rounded-full bg-white border border-[#142746] overflow-hidden">
            <div
              className="h-full bg-[#142746] transition-all duration-300"
              style={{ width: `${waterPct}%` }}
            />
          </div>

          <div className="flex items-center gap-2">
            {[250, 500].map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => addWaterLog(amt, selectedDate)}
                className="flex-1 min-h-[38px] rounded-xl bg-white border-[1.5px] border-[#142746] text-xs font-heading font-bold text-[#142746] hover:bg-[#E9FF91] transition-colors cursor-pointer"
              >
                +{amt} ml
              </button>
            ))}
          </div>
        </PastelCard>

        {/* Steps Snapshot */}
        <PastelCard tone="yellow" className="p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#142746] flex items-center gap-1.5">
              <Footprints className="w-4 h-4" /> Daily Steps
            </span>
            <button
              type="button"
              onClick={() => onJumpToTab("activity")}
              className="text-xs font-bold text-[#142746] underline cursor-pointer"
            >
              Manage →
            </button>
          </div>

          <div>
            <div className="font-heading font-extrabold text-2xl text-[#142746] stat-number">
              {energySummary.authoritativeDailySteps.toLocaleString()}{" "}
              <span className="text-sm font-bold text-[#142746]/70">
                / {energySummary.stepTarget.toLocaleString()}
              </span>
            </div>
            <p className="text-[11px] font-semibold text-[#142746]/75 mt-0.5">
              Est. {stepMetrics.estimatedDistanceKm} km · Est.{" "}
              {stepMetrics.estimatedCaloriesBurned} kcal
            </p>
          </div>

          <div className="w-full h-2.5 rounded-full bg-white border border-[#142746] overflow-hidden">
            <div
              className="h-full bg-[#142746] transition-all duration-300"
              style={{ width: `${stepPct}%` }}
            />
          </div>

          {energySummary.activitySessionSteps > 0 && (
            <p className="text-[11px] text-[#142746]/80">
              Includes {energySummary.activitySessionSteps.toLocaleString()} steps from logged activities (no double counting).
            </p>
          )}
        </PastelCard>

        {/* Unified Daily Energy Summary (Separated Categories, No Auto-Eating-Back) */}
        <PastelCard tone="white" className="md:col-span-2 lg:col-span-1 p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#142746] flex items-center gap-1.5">
              <Flame className="w-4 h-4 fill-[#F8C3B5]" /> Daily Energy Summary
            </span>
            <PastelBadge tone="coral">Fixed Target</PastelBadge>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between py-1.5 border-b border-[#142746]/10">
              <span className="font-semibold text-[#142746]">Food Intake</span>
              <span className="font-mono font-bold text-[#142746]">
                {Math.round(energySummary.caloriesConsumed).toLocaleString()} kcal
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-[#142746]/10">
              <span className="font-semibold text-[#142746] flex items-center gap-1">
                <Activity className="w-3.5 h-3.5" /> Walking / Activities
              </span>
              <span className="font-mono font-bold text-[#142746]">
                ~{energySummary.estimatedActivityCalories} kcal (est.)
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-[#142746]/10">
              <span className="font-semibold text-[#142746] flex items-center gap-1">
                <Dumbbell className="w-3.5 h-3.5" /> Workouts
              </span>
              <span className="font-mono font-semibold text-[#8993A5]">
                {energySummary.workoutDurationSeconds > 0
                  ? `${formatDuration(energySummary.workoutDurationSeconds)} (no HR burn data)`
                  : "0 logged"}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="font-bold text-[#142746]">Daily Calorie Target</span>
              <span className="font-mono font-extrabold text-[#142746]">
                {Math.round(energySummary.dailyCalorieTarget).toLocaleString()} kcal
              </span>
            </div>
          </div>

          <p className="text-[10px] text-[#8993A5] flex items-start gap-1.5 leading-snug">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#142746]" />
            <span>
              Activity calories are approximate estimates shown separately and never increase your calorie allowance.
            </span>
          </p>
        </PastelCard>
      </div>

      {showTargetsModal && (
        <NutritionTargetsModal onClose={() => setShowTargetsModal(false)} />
      )}
    </div>
  );
}
