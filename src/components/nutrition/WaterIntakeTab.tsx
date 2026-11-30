"use client";

import { useState, useMemo } from "react";
import { Droplets, Plus, Edit2, Trash2, Check, X, Target } from "lucide-react";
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
import { NeoButton, PastelCard, PastelBadge } from "@/components/ui/DesignSystem";
import { useWaterStore } from "@/stores/useWaterStore";
import { formatShortDate, getDateRangeDays } from "@/lib/nutrition/dates";

const QUICK_ADD_AMOUNTS = [150, 250, 500, 750];

interface WaterIntakeTabProps {
  selectedDate: string;
}

export default function WaterIntakeTab({ selectedDate }: WaterIntakeTabProps) {
  const {
    waterLogs,
    dailyTargetMl,
    addWaterLog,
    updateWaterLog,
    deleteWaterLog,
    setDailyWaterTarget,
  } = useWaterStore();

  const [customMl, setCustomMl] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editingTarget, setEditingTarget] = useState(false);
  const [targetInput, setTargetInput] = useState(String(dailyTargetMl));
  const [trendRange, setTrendRange] = useState<7 | 30>(7);

  const logsForDate = useMemo(
    () =>
      waterLogs
        .filter((w) => w.logDate === selectedDate)
        .sort(
          (a, b) =>
            new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime()
        ),
    [waterLogs, selectedDate]
  );

  const consumedMl = useMemo(
    () => logsForDate.reduce((sum, w) => sum + w.amountMl, 0),
    [logsForDate]
  );

  const remainingMl = Math.max(0, dailyTargetMl - consumedMl);
  const pct = Math.min(
    100,
    Math.round((consumedMl / Math.max(1, dailyTargetMl)) * 100)
  );

  const trendStats = useMemo(() => {
    const days = getDateRangeDays(selectedDate, trendRange);
    const byDate = new Map<string, number>();
    for (const log of waterLogs) {
      byDate.set(log.logDate, (byDate.get(log.logDate) || 0) + log.amountMl);
    }

    const chartData = days.map((d) => ({
      date: formatShortDate(d),
      ml: byDate.get(d) || 0,
    }));

    const loggedDays = chartData.filter((d) => d.ml > 0);
    const avgMl =
      loggedDays.length > 0
        ? Math.round(
            loggedDays.reduce((s, d) => s + d.ml, 0) / loggedDays.length
          )
        : 0;
    const goalMetCount = chartData.filter((d) => d.ml >= dailyTargetMl).length;

    return { chartData, avgMl, goalMetCount, loggedDaysCount: loggedDays.length };
  }, [waterLogs, selectedDate, trendRange, dailyTargetMl]);

  function handleCustomAdd(e: React.FormEvent) {
    e.preventDefault();
    const val = Number(customMl);
    if (!Number.isFinite(val) || val <= 0) return;
    addWaterLog(val, selectedDate);
    setCustomMl("");
  }

  function handleSaveTarget(e: React.FormEvent) {
    e.preventDefault();
    const val = Number(targetInput);
    if (!Number.isFinite(val) || val < 250) return;
    setDailyWaterTarget(val);
    setEditingTarget(false);
  }

  return (
    <div className="space-y-6">
      {/* Main Water Dashboard */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <PastelCard tone="green" className="lg:col-span-6 p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-[#142746]/80 flex items-center gap-1.5">
                <Droplets className="w-4 h-4" /> Daily Water Hydration
              </span>
              <div className="mt-1 flex items-baseline gap-2 flex-wrap">
                <span className="font-heading font-extrabold text-3xl sm:text-4xl text-[#142746] stat-number">
                  {consumedMl.toLocaleString()} ml
                </span>
                <span className="text-sm font-bold text-[#142746]/70">
                  ({(consumedMl / 1000).toFixed(2)} L)
                </span>
              </div>
              <p className="text-xs font-semibold text-[#142746]/80 mt-0.5">
                Target: {dailyTargetMl.toLocaleString()} ml · Remaining:{" "}
                {remainingMl.toLocaleString()} ml
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setTargetInput(String(dailyTargetMl));
                setEditingTarget((v) => !v);
              }}
              className="min-h-[38px] px-3 rounded-xl bg-white border-[1.5px] border-[#142746] text-xs font-heading font-bold text-[#142746] inline-flex items-center gap-1 cursor-pointer"
            >
              <Target className="w-3.5 h-3.5" /> Target
            </button>
          </div>

          {editingTarget && (
            <form
              onSubmit={handleSaveTarget}
              className="flex items-center gap-2 rounded-xl bg-white border border-[#142746] p-2.5"
            >
              <input
                type="number"
                min={250}
                max={15000}
                step={50}
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                className="flex-1 min-h-[38px] px-2.5 rounded-lg bg-[#FAF9FD] border border-[#142746]/40 text-xs font-mono font-bold"
              />
              <span className="text-xs font-bold text-[#8993A5]">ml</span>
              <NeoButton type="submit" size="sm" variant="primary">
                Save
              </NeoButton>
            </form>
          )}

          {/* Visual Fill Bar */}
          <div className="space-y-1.5">
            <div className="w-full h-5 rounded-full bg-white border-[1.5px] border-[#142746] overflow-hidden relative">
              <div
                className="h-full bg-[#142746] transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex justify-between text-xs font-bold text-[#142746]">
              <span>{pct}% completed</span>
              <span>{(dailyTargetMl / 1000).toFixed(2)} L daily goal</span>
            </div>
          </div>

          {/* Quick-Add Buttons */}
          <div className="space-y-2.5 pt-1">
            <div className="text-xs font-bold text-[#142746]">Quick Add Water</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {QUICK_ADD_AMOUNTS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => addWaterLog(amt, selectedDate)}
                  className="neo-btn min-h-[46px] rounded-xl bg-white hover:bg-[#E9FF91] border-[1.5px] border-[#142746] text-xs font-heading font-extrabold text-[#142746] cursor-pointer"
                >
                  +{amt} ml
                </button>
              ))}
            </div>

            <form onSubmit={handleCustomAdd} className="flex gap-2">
              <input
                type="number"
                min={10}
                max={5000}
                placeholder="Custom amount (ml)"
                value={customMl}
                onChange={(e) => setCustomMl(e.target.value)}
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-white border-[1.5px] border-[#142746] text-xs font-mono font-bold text-[#142746] placeholder:text-[#8993A5]"
              />
              <NeoButton type="submit" variant="primary">
                <Plus className="w-4 h-4" /> Add
              </NeoButton>
            </form>
          </div>

          <p className="text-[11px] text-[#142746]/75">
            Tracks explicitly logged water intake in millilitres (water from food is not included).
          </p>
        </PastelCard>

        {/* Daily Water Entries */}
        <PastelCard tone="white" className="lg:col-span-6 p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#142746]/10 pb-2.5">
            <h3 className="font-heading font-extrabold text-sm sm:text-base text-[#142746]">
              Entries on {selectedDate}
            </h3>
            <PastelBadge tone="white">{logsForDate.length} logs</PastelBadge>
          </div>

          {logsForDate.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#FAF9FD] border border-dashed border-[#142746]/25 text-center space-y-1">
              <Droplets className="w-6 h-6 mx-auto text-[#8993A5]" />
              <p className="text-xs font-bold text-[#142746]">No water logged on this date</p>
              <p className="text-[11px] text-[#8993A5]">
                Tap a quick-add button (+250 ml, +500 ml) to log hydration instantly.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
              {logsForDate.map((log) => {
                const timeStr = new Date(log.loggedAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                });
                const isEditing = editingId === log.id;

                return (
                  <div
                    key={log.id}
                    className="rounded-xl bg-[#FAF9FD] border border-[#142746]/20 px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    {isEditing ? (
                      <div className="flex items-center gap-2 flex-1">
                        <input
                          type="number"
                          min={10}
                          max={5000}
                          value={editAmount}
                          onChange={(e) => setEditAmount(e.target.value)}
                          className="w-28 min-h-[36px] px-2 rounded-lg bg-white border border-[#142746] text-xs font-mono font-bold"
                        />
                        <span className="text-xs font-bold text-[#8993A5]">ml</span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = Number(editAmount);
                            if (next > 0) updateWaterLog(log.id, { amountMl: next });
                            setEditingId(null);
                          }}
                          className="min-w-[32px] min-h-[32px] rounded-lg bg-[#142746] text-white flex items-center justify-center cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="min-w-[32px] min-h-[32px] rounded-lg bg-white border border-[#142746] flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5 text-[#142746]" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div>
                          <div className="text-xs sm:text-sm font-mono font-extrabold text-[#142746]">
                            +{log.amountMl} ml
                          </div>
                          <div className="text-[11px] text-[#8993A5]">{timeStr}</div>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(log.id);
                              setEditAmount(String(log.amountMl));
                            }}
                            className="min-w-[34px] min-h-[34px] rounded-lg hover:bg-white flex items-center justify-center cursor-pointer"
                            aria-label="Edit water entry"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-[#142746]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteWaterLog(log.id)}
                            className="min-w-[34px] min-h-[34px] rounded-lg hover:bg-[#F8C3B5] flex items-center justify-center cursor-pointer"
                            aria-label="Delete water entry"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-[#142746]" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </PastelCard>
      </div>

      {/* Hydration Trends */}
      <PastelCard tone="white" className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#142746]/10 pb-3">
          <div>
            <h3 className="font-heading font-extrabold text-base text-[#142746]">
              Hydration Trends
            </h3>
            <p className="text-xs text-[#8993A5]">
              Avg on logged days: {trendStats.avgMl.toLocaleString()} ml · Goal met:{" "}
              {trendStats.goalMetCount} / {trendRange} days
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#FAF9FD] border border-[#142746]">
            {([7, 30] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setTrendRange(r)}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  trendRange === r ? "bg-[#E9FF91] text-[#142746]" : "text-[#8993A5]"
                }`}
              >
                {r}D
              </button>
            ))}
          </div>
        </div>

        <div className="h-[220px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trendStats.chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
              <XAxis dataKey="date" stroke={CHART_AXIS_COLOR} fontSize={11} interval="preserveStartEnd" />
              <YAxis stroke={CHART_AXIS_COLOR} fontSize={11} width={48} />
              <Tooltip contentStyle={NEO_TOOLTIP_STYLE} />
              <ReferenceLine y={dailyTargetMl} stroke="#142746" strokeDasharray="4 4" />
              <Bar
                dataKey="ml"
                name="Water (ml)"
                fill="#BDF7B6"
                stroke="#142746"
                strokeWidth={1.5}
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </PastelCard>
    </div>
  );
}
