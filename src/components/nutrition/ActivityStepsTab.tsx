"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  Footprints,
  Activity,
  Plus,
  Edit2,
  Trash2,
  Target,
  AlertTriangle,
  Smartphone,
  Info,
} from "lucide-react";
import {
  ResponsiveContainer,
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
import { NeoButton, PastelBadge, PastelCard } from "@/components/ui/DesignSystem";
import { useActivityStore } from "@/stores/useActivityStore";
import { useBodyStore } from "@/stores/useBodyStore";
import {
  ACTIVITY_MET_TABLE,
  estimateActivityCaloriesBurned,
  estimateDailyStepMetrics,
} from "@/lib/nutrition/activity";
import { formatShortDate, getDateRangeDays } from "@/lib/nutrition/dates";
import { ActivityLogItem, ActivityType } from "@/types";

interface ActivityStepsTabProps {
  selectedDate: string;
}

export default function ActivityStepsTab({ selectedDate }: ActivityStepsTabProps) {
  const {
    stepLogs,
    activityLogs,
    defaultStepTarget,
    upsertDailySteps,
    setDefaultStepTarget,
    addActivityLog,
    updateActivityLog,
    deleteActivityLog,
  } = useActivityStore();
  const { weightLogs, userBodyProfile } = useBodyStore();

  const latestWeightKg = useMemo(() => {
    if (weightLogs.length > 0) {
      const w = weightLogs[0];
      return w.unit === "lb" ? w.weight / 2.20462 : w.weight;
    }
    return userBodyProfile.startingWeight || null;
  }, [weightLogs, userBodyProfile.startingWeight]);

  // Step UI state
  const stepLog = useMemo(
    () => stepLogs.find((s) => s.logDate === selectedDate) || null,
    [stepLogs, selectedDate]
  );
  const currentSteps = stepLog?.totalSteps ?? 0;
  const currentTarget = stepLog?.stepTarget ?? defaultStepTarget;

  const [stepsInput, setStepsInput] = useState("");
  const [confirmReplaceSteps, setConfirmReplaceSteps] = useState<{
    pendingValue: number;
    existingSteps: number;
  } | null>(null);
  const [editingStepTarget, setEditingStepTarget] = useState(false);
  const [stepTargetInput, setStepTargetInput] = useState(String(currentTarget));
  const [stepTrendRange, setStepTrendRange] = useState<7 | 30>(7);

  // Activity Modal / Form state
  const [showActivityForm, setShowActivityForm] = useState(false);
  const [editingActivity, setEditingActivity] = useState<ActivityLogItem | null>(null);
  const [actType, setActType] = useState<ActivityType>("walking");
  const [actStartTime, setActStartTime] = useState("");
  const [actDuration, setActDuration] = useState("30");
  const [actDistance, setActDistance] = useState("");
  const [actSteps, setActSteps] = useState("");
  const [actIncludesDaily, setActIncludesDaily] = useState(true);
  const [actNotes, setActNotes] = useState("");

  const stepMetrics = useMemo(
    () => estimateDailyStepMetrics(currentSteps, latestWeightKg),
    [currentSteps, latestWeightKg]
  );

  const stepPct = Math.min(
    100,
    Math.round((currentSteps / Math.max(1, currentTarget)) * 100)
  );
  const remainingSteps = Math.max(0, currentTarget - currentSteps);

  const activitiesForDate = useMemo(
    () => activityLogs.filter((a) => a.activityDate === selectedDate),
    [activityLogs, selectedDate]
  );

  const activityTotals = useMemo(() => {
    let totalMin = 0;
    let walkingKm = 0;
    let runningKm = 0;
    let activitySteps = 0;
    let activityBurn = 0;

    for (const a of activitiesForDate) {
      totalMin += a.durationMinutes || 0;
      activityBurn += a.estimatedCaloriesBurned || 0;
      if (a.steps) activitySteps += a.steps;
      if (a.activityType === "walking" || a.activityType === "brisk_walking") {
        walkingKm += a.distanceKm || 0;
      } else if (a.activityType === "running") {
        runningKm += a.distanceKm || 0;
      }
    }

    return {
      totalMin: Math.round(totalMin * 10) / 10,
      walkingKm: Math.round(walkingKm * 100) / 100,
      runningKm: Math.round(runningKm * 100) / 100,
      activitySteps,
      activityBurn: Math.round(activityBurn),
    };
  }, [activitiesForDate]);

  const liveActivityPreview = useMemo(() => {
    return estimateActivityCaloriesBurned({
      activityType: actType,
      durationMinutes: Number(actDuration) || 0,
      distanceKm: actDistance.trim() ? Number(actDistance) : null,
      bodyWeightKg: latestWeightKg,
    });
  }, [actType, actDuration, actDistance, latestWeightKg]);

  const stepTrendStats = useMemo(() => {
    const days = getDateRangeDays(selectedDate, stepTrendRange);
    const byDate = new Map(stepLogs.map((s) => [s.logDate, s]));
    const chartData = days.map((d) => ({
      date: formatShortDate(d),
      steps: byDate.get(d)?.totalSteps || 0,
    }));
    const logged = chartData.filter((d) => d.steps > 0);
    const avgSteps =
      logged.length > 0
        ? Math.round(logged.reduce((s, d) => s + d.steps, 0) / logged.length)
        : 0;
    const targetHitDays = days.filter((d) => {
      const rec = byDate.get(d);
      return rec && rec.totalSteps >= (rec.stepTarget || defaultStepTarget);
    }).length;
    return { chartData, avgSteps, targetHitDays };
  }, [stepLogs, selectedDate, stepTrendRange, defaultStepTarget]);

  function handleSaveSteps(e: React.FormEvent) {
    e.preventDefault();
    const num = Number(stepsInput);
    if (!Number.isFinite(num) || num < 0) return;

    const res = upsertDailySteps({
      logDate: selectedDate,
      totalSteps: num,
      stepTarget: currentTarget,
      confirmOverwrite: false,
    });

    if (res.requiresConfirmation && res.existingSteps !== undefined) {
      setConfirmReplaceSteps({
        pendingValue: Math.round(num),
        existingSteps: res.existingSteps,
      });
      return;
    }

    setStepsInput("");
    setConfirmReplaceSteps(null);
  }

  function handleConfirmReplaceSteps() {
    if (!confirmReplaceSteps) return;
    upsertDailySteps({
      logDate: selectedDate,
      totalSteps: confirmReplaceSteps.pendingValue,
      stepTarget: currentTarget,
      confirmOverwrite: true,
    });
    setStepsInput("");
    setConfirmReplaceSteps(null);
  }

  function handleSaveStepTarget(e: React.FormEvent) {
    e.preventDefault();
    const val = Number(stepTargetInput);
    if (!Number.isFinite(val) || val < 500) return;
    setDefaultStepTarget(val, selectedDate);
    setEditingStepTarget(false);
  }

  function openNewActivityModal() {
    setEditingActivity(null);
    setActType("walking");
    setActStartTime("");
    setActDuration("30");
    setActDistance("");
    setActSteps("");
    setActIncludesDaily(true);
    setActNotes("");
    setShowActivityForm(true);
  }

  function openEditActivityModal(act: ActivityLogItem) {
    setEditingActivity(act);
    setActType(act.activityType);
    setActStartTime(act.startTime || "");
    setActDuration(String(act.durationMinutes));
    setActDistance(act.distanceKm != null ? String(act.distanceKm) : "");
    setActSteps(act.steps != null ? String(act.steps) : "");
    setActIncludesDaily(act.includesInDailySteps);
    setActNotes(act.notes || "");
    setShowActivityForm(true);
  }

  function handleSaveActivity(e: React.FormEvent) {
    e.preventDefault();
    const dur = Number(actDuration) || 0;
    const dist = actDistance.trim() ? Number(actDistance) : null;
    if (dur <= 0 && (!dist || dist <= 0)) return;

    const payload = {
      activityType: actType,
      activityDate: selectedDate,
      startTime: actStartTime.trim() || null,
      durationMinutes: dur > 0 ? dur : null,
      distanceKm: dist,
      steps: actSteps.trim() ? Number(actSteps) : null,
      includesInDailySteps: actIncludesDaily,
      bodyWeightKg: latestWeightKg,
      notes: actNotes.trim() || null,
    };

    if (editingActivity) {
      updateActivityLog(editingActivity.id, payload, latestWeightKg);
    } else {
      addActivityLog(payload);
    }

    setShowActivityForm(false);
    setEditingActivity(null);
  }

  return (
    <div className="space-y-6">
      {/* Row 1: Authoritative Daily Steps + Activity Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Daily Steps Card */}
        <PastelCard tone="yellow" className="lg:col-span-6 p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-[#142746]/80 flex items-center gap-1.5">
                <Footprints className="w-4 h-4" /> Authoritative Daily Steps
              </span>
              <div className="mt-1 flex items-baseline gap-2 flex-wrap">
                <span className="font-heading font-extrabold text-3xl sm:text-4xl text-[#142746] stat-number">
                  {currentSteps.toLocaleString()}
                </span>
                <span className="text-sm font-bold text-[#142746]/70">
                  / {currentTarget.toLocaleString()} steps
                </span>
              </div>
              <p className="text-xs font-semibold text-[#142746]/80 mt-0.5">
                {remainingSteps.toLocaleString()} steps remaining · Est.{" "}
                {stepMetrics.estimatedDistanceKm} km · Est.{" "}
                {stepMetrics.estimatedCaloriesBurned} kcal
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setStepTargetInput(String(currentTarget));
                setEditingStepTarget((v) => !v);
              }}
              className="min-h-[38px] px-3 rounded-xl bg-white border-[1.5px] border-[#142746] text-xs font-heading font-bold text-[#142746] inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Target className="w-3.5 h-3.5" /> Goal
            </button>
          </div>

          {editingStepTarget && (
            <form
              onSubmit={handleSaveStepTarget}
              className="flex items-center gap-2 rounded-xl bg-white border border-[#142746] p-2.5"
            >
              <input
                type="number"
                min={500}
                max={100000}
                step={500}
                value={stepTargetInput}
                onChange={(e) => setStepTargetInput(e.target.value)}
                className="flex-1 min-h-[38px] px-2.5 rounded-lg bg-[#FAF9FD] border border-[#142746]/40 text-xs font-mono font-bold"
              />
              <NeoButton type="submit" size="sm" variant="primary">
                Save Goal
              </NeoButton>
            </form>
          )}

          <div className="space-y-1.5">
            <div className="w-full h-4 rounded-full bg-white border-[1.5px] border-[#142746] overflow-hidden">
              <div
                className="h-full bg-[#142746] transition-all duration-300"
                style={{ width: `${stepPct}%` }}
              />
            </div>
            <div className="flex justify-between text-xs font-bold text-[#142746]">
              <span>{stepPct}% of daily step goal</span>
              <span>Approx. estimates (0.75m stride)</span>
            </div>
          </div>

          <form onSubmit={handleSaveSteps} className="flex gap-2">
            <input
              type="number"
              min={0}
              max={200000}
              placeholder={
                currentSteps > 0
                  ? `Enter new total to replace ${currentSteps.toLocaleString()}`
                  : "Enter total daily steps (e.g. 8500)"
              }
              value={stepsInput}
              onChange={(e) => setStepsInput(e.target.value)}
              className="flex-1 min-h-[44px] px-3 rounded-xl bg-white border-[1.5px] border-[#142746] text-xs font-mono font-bold text-[#142746] placeholder:text-[#8993A5]"
            />
            <NeoButton type="submit" variant="primary">
              {currentSteps > 0 ? "Update" : "Save"}
            </NeoButton>
          </form>

          {confirmReplaceSteps && (
            <div
              role="alert"
              className="rounded-xl bg-[#F8C3B5] border-[1.5px] border-[#142746] p-3 space-y-2"
            >
              <div className="text-xs font-bold text-[#142746] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {selectedDate} already has{" "}
                  {confirmReplaceSteps.existingSteps.toLocaleString()} steps. Replace with{" "}
                  {confirmReplaceSteps.pendingValue.toLocaleString()} steps?
                </span>
              </div>
              <div className="flex justify-end gap-2">
                <NeoButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setConfirmReplaceSteps(null)}
                >
                  Cancel
                </NeoButton>
                <NeoButton
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={handleConfirmReplaceSteps}
                >
                  Confirm Replace
                </NeoButton>
              </div>
            </div>
          )}

          <div className="rounded-xl bg-white/80 border border-[#142746]/30 p-3 flex items-start gap-2 text-[11px] text-[#142746]/80">
            <Smartphone className="w-4 h-4 shrink-0 mt-0.5 text-[#142746]" />
            <span>
              Manual step tracking active. Schema is ready for future Android Health Connect & Apple Health adapters (automatic sync is not currently enabled).
            </span>
          </div>
        </PastelCard>

        {/* Walking & Running Activity Sessions Card */}
        <PastelCard tone="white" className="lg:col-span-6 p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-2 border-b border-[#142746]/10 pb-3">
            <div>
              <h3 className="font-heading font-extrabold text-base text-[#142746] flex items-center gap-1.5">
                <Activity className="w-4 h-4" /> Walking, Running & Cardio Logs
              </h3>
              <p className="text-xs text-[#8993A5] mt-0.5">
                {activityTotals.totalMin} min · Walk {activityTotals.walkingKm} km · Run{" "}
                {activityTotals.runningKm} km · ~{activityTotals.activityBurn} kcal (est.)
              </p>
            </div>
            <NeoButton size="sm" variant="lime" onClick={openNewActivityModal}>
              <Plus className="w-3.5 h-3.5" /> Log Activity
            </NeoButton>
          </div>

          <div className="rounded-xl bg-[#EBCBF7]/45 border border-[#142746]/40 p-3 text-[11px] text-[#142746] flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>No double counting:</strong> Your daily step total ({currentSteps.toLocaleString()}) is authoritative. Activity steps ({activityTotals.activitySteps.toLocaleString()}) are tracked as session details and never added on top of daily steps.
            </span>
          </div>

          {!latestWeightKg && (
            <div className="rounded-xl bg-[#F2FA91] border border-[#142746] px-3 py-2 text-[11px] font-semibold text-[#142746] flex items-center justify-between gap-2">
              <span>No body weight logged — MET estimates use 70 kg fallback.</span>
              <Link href="/weight-tracker" className="underline font-bold shrink-0">
                Add Weight →
              </Link>
            </div>
          )}

          {activitiesForDate.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#FAF9FD] border border-dashed border-[#142746]/25 text-center space-y-1">
              <p className="text-xs font-bold text-[#142746]">
                No walking or cardio sessions logged on {selectedDate}
              </p>
              <p className="text-[11px] text-[#8993A5]">
                Log walks, runs, or cycling sessions with duration, distance, and optional steps.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
              {activitiesForDate.map((act) => (
                <div
                  key={act.id}
                  className="rounded-xl bg-[#FAF9FD] border border-[#142746]/25 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-heading font-bold text-xs sm:text-sm text-[#142746]">
                        {ACTIVITY_MET_TABLE[act.activityType]?.label || act.activityType}
                      </span>
                      <PastelBadge tone="coral">
                        ~{Math.round(act.estimatedCaloriesBurned)} kcal est.
                      </PastelBadge>
                      {act.startTime && (
                        <span className="text-[10px] text-[#8993A5] font-mono">
                          {act.startTime}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#8993A5] mt-0.5">
                      {act.durationMinutes} min
                      {act.distanceKm ? ` · ${act.distanceKm} km` : ""}
                      {act.steps ? ` · ${act.steps.toLocaleString()} steps` : ""}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditActivityModal(act)}
                      className="min-w-[34px] min-h-[34px] rounded-lg hover:bg-white flex items-center justify-center cursor-pointer"
                      aria-label="Edit activity"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-[#142746]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteActivityLog(act.id)}
                      className="min-w-[34px] min-h-[34px] rounded-lg hover:bg-[#F8C3B5] flex items-center justify-center cursor-pointer"
                      aria-label="Delete activity"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-[#142746]" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </PastelCard>
      </div>

      {/* Step History & Averages Chart */}
      <PastelCard tone="white" className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#142746]/10 pb-3">
          <div>
            <h3 className="font-heading font-extrabold text-base text-[#142746]">
              Daily Step History
            </h3>
            <p className="text-xs text-[#8993A5]">
              Avg on logged days: {stepTrendStats.avgSteps.toLocaleString()} steps · Target hit:{" "}
              {stepTrendStats.targetHitDays} / {stepTrendRange} days
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#FAF9FD] border border-[#142746]">
            {([7, 30] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setStepTrendRange(r)}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  stepTrendRange === r ? "bg-[#E9FF91] text-[#142746]" : "text-[#8993A5]"
                }`}
              >
                {r}D
              </button>
            ))}
          </div>
        </div>

        <div className="h-[220px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stepTrendStats.chartData} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
              <XAxis dataKey="date" stroke={CHART_AXIS_COLOR} fontSize={11} interval="preserveStartEnd" />
              <YAxis stroke={CHART_AXIS_COLOR} fontSize={11} width={48} />
              <Tooltip contentStyle={NEO_TOOLTIP_STYLE} />
              <ReferenceLine y={currentTarget} stroke="#142746" strokeDasharray="4 4" />
              <Bar
                dataKey="steps"
                name="Daily Steps"
                fill="#F2FA91"
                stroke="#142746"
                strokeWidth={1.5}
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </PastelCard>

      {/* Activity Logger Modal */}
      {showActivityForm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#142746]/55 p-0 sm:p-4">
          <form
            onSubmit={handleSaveActivity}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white border-[2px] border-[#142746] shadow-neo-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#142746]/15 pb-3">
              <h3 className="font-heading font-extrabold text-base text-[#142746]">
                {editingActivity ? "Edit Activity Log" : "Log Walking / Running / Cardio"}
              </h3>
              <button
                type="button"
                onClick={() => setShowActivityForm(false)}
                className="text-xs font-bold underline cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#142746] mb-1">
                  Activity Type
                </label>
                <select
                  value={actType}
                  onChange={(e) => setActType(e.target.value as ActivityType)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#FAF9FD] border border-[#142746] text-xs font-bold"
                >
                  {(Object.keys(ACTIVITY_MET_TABLE) as ActivityType[]).map((t) => (
                    <option key={t} value={t}>
                      {ACTIVITY_MET_TABLE[t].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#142746] mb-1">
                  Start Time (optional)
                </label>
                <input
                  type="time"
                  value={actStartTime}
                  onChange={(e) => setActStartTime(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#FAF9FD] border border-[#142746] text-xs font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-[#142746] mb-1">
                  Duration (min)
                </label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={actDuration}
                  onChange={(e) => setActDuration(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#FAF9FD] border border-[#142746] text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#142746] mb-1">
                  Distance (km)
                </label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  placeholder="e.g. 2.5"
                  value={actDistance}
                  onChange={(e) => setActDistance(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#FAF9FD] border border-[#142746] text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#142746] mb-1">
                  Steps (opt.)
                </label>
                <input
                  type="number"
                  min={0}
                  placeholder="e.g. 3200"
                  value={actSteps}
                  onChange={(e) => setActSteps(e.target.value)}
                  className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#FAF9FD] border border-[#142746] text-xs font-mono font-bold"
                />
              </div>
            </div>

            <label className="flex items-start gap-2 rounded-xl bg-[#FAF9FD] border border-[#142746]/25 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={actIncludesDaily}
                onChange={(e) => setActIncludesDaily(e.target.checked)}
                className="mt-0.5"
              />
              <span className="text-[11px] text-[#142746]">
                <strong>Already part of Daily Step Total:</strong> Keep this session&apos;s steps separate from your authoritative daily step counter (prevents double counting).
              </span>
            </label>

            <div>
              <label className="block text-xs font-bold text-[#142746] mb-1">
                Notes (optional)
              </label>
              <input
                type="text"
                placeholder="Morning park walk..."
                value={actNotes}
                onChange={(e) => setActNotes(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#FAF9FD] border border-[#142746]/50 text-xs"
              />
            </div>

            <div className="rounded-xl bg-[#E9FF91]/55 border border-[#142746] p-3 text-xs text-[#142746] space-y-1">
              <div className="flex justify-between font-bold">
                <span>Estimated Burn (Approximate)</span>
                <span className="font-mono">{liveActivityPreview.estimatedCalories} kcal</span>
              </div>
              <p className="text-[10px] text-[#142746]/80">
                Formula: {liveActivityPreview.formulaSource}
                {liveActivityPreview.usedFallbackWeight ? " (fallback 70 kg)" : ""}
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <NeoButton
                type="button"
                variant="secondary"
                onClick={() => setShowActivityForm(false)}
              >
                Cancel
              </NeoButton>
              <NeoButton type="submit" variant="primary">
                {editingActivity ? "Save Changes" : "Save Activity"}
              </NeoButton>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
