"use client";

import { useState, useMemo } from "react";
import { Calendar, TrendingUp, Droplets, Footprints } from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from "recharts";
import {
  NEO_TOOLTIP_STYLE,
  CHART_GRID_COLOR,
  CHART_AXIS_COLOR,
} from "@/components/charts/chartStyles";
import { PastelCard } from "@/components/ui/DesignSystem";
import { useNutritionStore } from "@/stores/useNutritionStore";
import { useWaterStore } from "@/stores/useWaterStore";
import { useActivityStore } from "@/stores/useActivityStore";
import {
  formatShortDate,
  getDateRangeDays,
  getInclusiveDateRange,
  shiftLocalDate,
} from "@/lib/nutrition/dates";
import { sumMealItemsNutrition } from "@/lib/nutrition/units";

interface NutritionHistoryTabProps {
  selectedDate: string;
}

export default function NutritionHistoryTab({ selectedDate }: NutritionHistoryTabProps) {
  const { mealLogs, targets } = useNutritionStore();
  const { waterLogs, dailyTargetMl } = useWaterStore();
  const { stepLogs, activityLogs, defaultStepTarget } = useActivityStore();

  const [preset, setPreset] = useState<7 | 30 | 90 | "custom">(30);
  const [customStart, setCustomStart] = useState(shiftLocalDate(selectedDate, -14));
  const [customEnd, setCustomEnd] = useState(selectedDate);

  const dateList = useMemo(() => {
    if (preset === "custom") {
      const range = getInclusiveDateRange(customStart, customEnd);
      return range.length > 0 ? range : getDateRangeDays(selectedDate, 7);
    }
    return getDateRangeDays(selectedDate, preset);
  }, [preset, customStart, customEnd, selectedDate]);

  const analytics = useMemo(() => {
    const mealsByDate = new Map<string, typeof mealLogs>();
    for (const m of mealLogs) {
      const list = mealsByDate.get(m.logDate) || [];
      list.push(m);
      mealsByDate.set(m.logDate, list);
    }

    const waterByDate = new Map<string, number>();
    for (const w of waterLogs) {
      waterByDate.set(w.logDate, (waterByDate.get(w.logDate) || 0) + w.amountMl);
    }

    const stepsByDate = new Map(stepLogs.map((s) => [s.logDate, s]));

    const actByDate = new Map<
      string,
      { walkKm: number; runKm: number; durationMin: number; calories: number }
    >();
    for (const a of activityLogs) {
      const cur = actByDate.get(a.activityDate) || {
        walkKm: 0,
        runKm: 0,
        durationMin: 0,
        calories: 0,
      };
      cur.durationMin += a.durationMinutes || 0;
      cur.calories += a.estimatedCaloriesBurned || 0;
      if (a.activityType === "walking" || a.activityType === "brisk_walking") {
        cur.walkKm += a.distanceKm || 0;
      } else if (a.activityType === "running") {
        cur.runKm += a.distanceKm || 0;
      }
      actByDate.set(a.activityDate, cur);
    }

    const series = dateList.map((d) => {
      const macros = sumMealItemsNutrition(mealsByDate.get(d) || []);
      const waterMl = waterByDate.get(d) || 0;
      const stepRec = stepsByDate.get(d);
      const act = actByDate.get(d) || {
        walkKm: 0,
        runKm: 0,
        durationMin: 0,
        calories: 0,
      };
      return {
        rawDate: d,
        date: formatShortDate(d),
        calories: Math.round(macros.calories),
        protein: Math.round(macros.protein),
        carbs: Math.round(macros.carbohydrates),
        fat: Math.round(macros.fat),
        fibre: Math.round(macros.fibre),
        waterMl,
        steps: stepRec?.totalSteps || 0,
        activityCalories: Math.round(act.calories),
        walkKm: Math.round(act.walkKm * 10) / 10,
        runKm: Math.round(act.runKm * 10) / 10,
        durationMin: Math.round(act.durationMin),
      };
    });

    const foodDays = series.filter((d) => d.calories > 0);
    const avgCalories =
      foodDays.length > 0
        ? Math.round(foodDays.reduce((s, d) => s + d.calories, 0) / foodDays.length)
        : 0;
    const consistentFoodDays = foodDays.filter((d) => {
      const diffPct =
        Math.abs(d.calories - targets.dailyCalories) / Math.max(1, targets.dailyCalories);
      return diffPct <= 0.15;
    }).length;
    const calorieConsistencyPct =
      foodDays.length > 0
        ? Math.round((consistentFoodDays / foodDays.length) * 100)
        : 0;

    const waterDays = series.filter((d) => d.waterMl > 0);
    const avgWaterMl =
      waterDays.length > 0
        ? Math.round(waterDays.reduce((s, d) => s + d.waterMl, 0) / waterDays.length)
        : 0;
    const waterGoalDays = series.filter((d) => d.waterMl >= dailyTargetMl).length;

    const stepDays = series.filter((d) => d.steps > 0);
    const avgSteps =
      stepDays.length > 0
        ? Math.round(stepDays.reduce((s, d) => s + d.steps, 0) / stepDays.length)
        : 0;
    const totalActivityBurn = series.reduce((s, d) => s + d.activityCalories, 0);
    const totalWalkKm =
      Math.round(series.reduce((s, d) => s + d.walkKm, 0) * 10) / 10;
    const totalRunKm =
      Math.round(series.reduce((s, d) => s + d.runKm, 0) * 10) / 10;

    return {
      series,
      hasAnyFood: foodDays.length > 0,
      hasAnyWater: waterDays.length > 0,
      hasAnyStepsOrAct: stepDays.length > 0 || totalActivityBurn > 0,
      avgCalories,
      calorieConsistencyPct,
      avgWaterMl,
      waterGoalDays,
      avgSteps,
      totalActivityBurn,
      totalWalkKm,
      totalRunKm,
    };
  }, [
    dateList,
    mealLogs,
    waterLogs,
    stepLogs,
    activityLogs,
    targets.dailyCalories,
    dailyTargetMl,
  ]);

  return (
    <div className="space-y-6">
      {/* Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white border-[1.5px] border-[#142746]">
          {(
            [
              { label: "7D", value: 7 },
              { label: "30D", value: 30 },
              { label: "90D", value: 90 },
              { label: "Custom", value: "custom" },
            ] as const
          ).map((f) => (
            <button
              key={String(f.value)}
              type="button"
              onClick={() => setPreset(f.value)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-heading font-bold cursor-pointer ${
                preset === f.value ? "bg-[#E9FF91] text-[#142746]" : "text-[#8993A5]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {preset === "custom" && (
          <div className="flex items-center gap-2 flex-wrap">
            <Calendar className="w-4 h-4 text-[#142746]" />
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="min-h-[38px] px-2.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-xs font-bold"
            />
            <span className="text-xs font-bold text-[#142746]">to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="min-h-[38px] px-2.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-xs font-bold"
            />
          </div>
        )}
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <PastelCard tone="white" className="p-4 space-y-1">
          <div className="text-xs font-bold text-[#8993A5] flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-[#142746]" /> Avg Daily Calories
          </div>
          <div className="font-heading font-extrabold text-2xl text-[#142746] stat-number">
            {analytics.avgCalories.toLocaleString()} kcal
          </div>
          <p className="text-[11px] font-semibold text-[#8993A5]">
            Target consistency (±15%): {analytics.calorieConsistencyPct}%
          </p>
        </PastelCard>

        <PastelCard tone="green" className="p-4 space-y-1">
          <div className="text-xs font-bold text-[#142746]/80 flex items-center gap-1.5">
            <Droplets className="w-3.5 h-3.5" /> Avg Water Intake
          </div>
          <div className="font-heading font-extrabold text-2xl text-[#142746] stat-number">
            {analytics.avgWaterMl.toLocaleString()} ml
          </div>
          <p className="text-[11px] font-semibold text-[#142746]/75">
            Goal met: {analytics.waterGoalDays} / {dateList.length} days
          </p>
        </PastelCard>

        <PastelCard tone="yellow" className="p-4 space-y-1">
          <div className="text-xs font-bold text-[#142746]/80 flex items-center gap-1.5">
            <Footprints className="w-3.5 h-3.5" /> Avg Daily Steps
          </div>
          <div className="font-heading font-extrabold text-2xl text-[#142746] stat-number">
            {analytics.avgSteps.toLocaleString()}
          </div>
          <p className="text-[11px] font-semibold text-[#142746]/75">
            Target: {defaultStepTarget.toLocaleString()} steps/day
          </p>
        </PastelCard>

        <PastelCard tone="coral" className="p-4 space-y-1">
          <div className="text-xs font-bold text-[#142746]/80">
            Activity Distance & Burn (Est.)
          </div>
          <div className="font-heading font-extrabold text-2xl text-[#142746] stat-number">
            ~{analytics.totalActivityBurn.toLocaleString()} kcal
          </div>
          <p className="text-[11px] font-semibold text-[#142746]/80">
            Walk {analytics.totalWalkKm} km · Run {analytics.totalRunKm} km
          </p>
        </PastelCard>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <PastelCard tone="white" className="p-5 space-y-3">
          <h3 className="font-heading font-extrabold text-sm sm:text-base text-[#142746]">
            Daily Calorie Intake vs Target
          </h3>
          <div className="h-[220px] w-full min-w-0">
            {!analytics.hasAnyFood ? (
              <div className="h-full rounded-xl bg-[#FAF9FD] border border-dashed border-[#142746]/25 flex items-center justify-center text-xs font-semibold text-[#8993A5] p-4 text-center">
                No food diary logs in this date range.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.series} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                  <XAxis dataKey="date" stroke={CHART_AXIS_COLOR} fontSize={11} interval="preserveStartEnd" />
                  <YAxis stroke={CHART_AXIS_COLOR} fontSize={11} width={48} />
                  <Tooltip contentStyle={NEO_TOOLTIP_STYLE} />
                  <ReferenceLine y={targets.dailyCalories} stroke="#142746" strokeDasharray="4 4" />
                  <Area
                    type="monotone"
                    dataKey="calories"
                    name="Calories (kcal)"
                    stroke="#142746"
                    strokeWidth={2}
                    fill="#E9FF91"
                    fillOpacity={0.75}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </PastelCard>

        <PastelCard tone="white" className="p-5 space-y-3">
          <h3 className="font-heading font-extrabold text-sm sm:text-base text-[#142746]">
            Protein, Carbs, Fat & Fibre Trends (g)
          </h3>
          <div className="h-[220px] w-full min-w-0">
            {!analytics.hasAnyFood ? (
              <div className="h-full rounded-xl bg-[#FAF9FD] border border-dashed border-[#142746]/25 flex items-center justify-center text-xs font-semibold text-[#8993A5] p-4 text-center">
                Log meals to visualize macro intake trends over time.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.series} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                  <XAxis dataKey="date" stroke={CHART_AXIS_COLOR} fontSize={11} interval="preserveStartEnd" />
                  <YAxis stroke={CHART_AXIS_COLOR} fontSize={11} width={44} />
                  <Tooltip contentStyle={NEO_TOOLTIP_STYLE} />
                  <Line type="monotone" dataKey="protein" name="Protein (g)" stroke="#142746" strokeWidth={2.5} dot={false} />
                  <Line type="monotone" dataKey="carbs" name="Carbs (g)" stroke="#15803d" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="fat" name="Fat (g)" stroke="#c2410c" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="fibre" name="Fibre (g)" stroke="#7e22ce" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </PastelCard>

        <PastelCard tone="white" className="p-5 space-y-3">
          <h3 className="font-heading font-extrabold text-sm sm:text-base text-[#142746]">
            Hydration History (ml)
          </h3>
          <div className="h-[220px] w-full min-w-0">
            {!analytics.hasAnyWater ? (
              <div className="h-full rounded-xl bg-[#FAF9FD] border border-dashed border-[#142746]/25 flex items-center justify-center text-xs font-semibold text-[#8993A5] p-4 text-center">
                No water logs recorded in this date range.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.series} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                  <XAxis dataKey="date" stroke={CHART_AXIS_COLOR} fontSize={11} interval="preserveStartEnd" />
                  <YAxis stroke={CHART_AXIS_COLOR} fontSize={11} width={48} />
                  <Tooltip contentStyle={NEO_TOOLTIP_STYLE} />
                  <ReferenceLine y={dailyTargetMl} stroke="#142746" strokeDasharray="4 4" />
                  <Bar dataKey="waterMl" name="Water (ml)" fill="#BDF7B6" stroke="#142746" strokeWidth={1.2} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </PastelCard>

        <PastelCard tone="white" className="p-5 space-y-3">
          <h3 className="font-heading font-extrabold text-sm sm:text-base text-[#142746]">
            Daily Steps & Activity Burn
          </h3>
          <div className="h-[220px] w-full min-w-0">
            {!analytics.hasAnyStepsOrAct ? (
              <div className="h-full rounded-xl bg-[#FAF9FD] border border-dashed border-[#142746]/25 flex items-center justify-center text-xs font-semibold text-[#8993A5] p-4 text-center">
                No step totals or activities logged in this date range.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.series} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                  <XAxis dataKey="date" stroke={CHART_AXIS_COLOR} fontSize={11} interval="preserveStartEnd" />
                  <YAxis stroke={CHART_AXIS_COLOR} fontSize={11} width={48} />
                  <Tooltip contentStyle={NEO_TOOLTIP_STYLE} />
                  <Bar dataKey="steps" name="Daily Steps" fill="#F2FA91" stroke="#142746" strokeWidth={1.2} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </PastelCard>
      </div>
    </div>
  );
}
