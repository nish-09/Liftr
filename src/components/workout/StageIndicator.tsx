"use client";

import React from "react";
import { Check, SkipForward, Flame, Dumbbell, Wind, Flag } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SectionStatus, StageDurationsSummary, WorkoutStage } from "@/types/workoutLifecycle";

interface StageIndicatorProps {
  currentStage: WorkoutStage;
  warmupStatus: SectionStatus;
  mainStatus: SectionStatus;
  mobilityStatus: SectionStatus;
  durations: StageDurationsSummary;
  onNavigateToStage: (stage: "warmup" | "main" | "mobility") => void;
}

function formatMiniTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export function StageIndicator({
  currentStage,
  warmupStatus,
  mainStatus,
  mobilityStatus,
  durations,
  onNavigateToStage,
}: StageIndicatorProps) {
  const stages: Array<{
    key: "warmup" | "main" | "mobility";
    step: string;
    label: string;
    status: SectionStatus;
    seconds: number;
    icon: React.ReactNode;
  }> = [
    {
      key: "warmup",
      step: "01",
      label: "Warm-up",
      status: warmupStatus,
      seconds: durations.warmupSeconds,
      icon: <Flame className="h-3.5 w-3.5" />,
    },
    {
      key: "main",
      step: "02",
      label: "Main Workout",
      status: mainStatus,
      seconds: durations.mainSeconds,
      icon: <Dumbbell className="h-3.5 w-3.5" />,
    },
    {
      key: "mobility",
      step: "03",
      label: "Mobility",
      status: mobilityStatus,
      seconds: durations.mobilitySeconds,
      icon: <Wind className="h-3.5 w-3.5" />,
    },
  ];

  return (
    <div className="bg-white rounded-[22px] border border-[#142746]/10 p-3 shadow-sm">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {stages.map((st) => {
          const isCurrent = currentStage === st.key;
          const isCompleted = st.status === "completed";
          const isSkipped = st.status === "skipped";

          return (
            <button
              key={st.key}
              type="button"
              onClick={() => onNavigateToStage(st.key)}
              className={cn(
                "flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer",
                isCurrent
                  ? "bg-[#142746] text-white border-[#142746] shadow-sm"
                  : isCompleted
                    ? "bg-[#BDF7B6]/45 text-[#142746] border-[#BDF7B6] hover:bg-[#BDF7B6]/70"
                    : isSkipped
                      ? "bg-[#F2FA91]/55 text-[#142746] border-[#142746]/15 hover:bg-[#F2FA91]/80"
                      : "bg-[#F8FAFC] text-[#8993A5] border-gray-100 hover:bg-gray-100"
              )}
            >
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className={cn(
                    "h-7 w-7 rounded-lg flex items-center justify-center shrink-0 font-black text-xs",
                    isCurrent
                      ? "bg-[#E9FF91] text-[#142746]"
                      : isCompleted
                        ? "bg-[#142746] text-[#BDF7B6]"
                        : isSkipped
                          ? "bg-[#142746]/15 text-[#142746]"
                          : "bg-white text-[#8993A5] border border-gray-200"
                  )}
                >
                  {isCompleted ? <Check className="h-3.5 w-3.5" /> : isSkipped ? <SkipForward className="h-3.5 w-3.5" /> : st.icon}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-black uppercase tracking-wider opacity-75">
                      {st.step}
                    </span>
                    <span className="text-xs font-extrabold truncate">{st.label}</span>
                  </div>
                  <div className="text-[10px] font-bold opacity-80">
                    {isCurrent
                      ? "Active Stage"
                      : isCompleted
                        ? "Completed"
                        : isSkipped
                          ? "Skipped"
                          : "Pending"}
                  </div>
                </div>
              </div>

              <span
                className={cn(
                  "text-xs font-mono font-bold tabular-nums shrink-0 px-2 py-0.5 rounded-md",
                  isCurrent
                    ? "bg-white/15 text-[#E9FF91]"
                    : "bg-white/70 text-[#142746]"
                )}
              >
                {formatMiniTime(st.seconds)}
              </span>
            </button>
          );
        })}
      </div>

      {currentStage === "ready_to_finish" && (
        <div className="mt-2.5 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#BDF7B6]/45 border border-[#BDF7B6] text-[#142746]">
          <div className="flex items-center gap-2 text-xs font-bold">
            <Flag className="h-3.5 w-3.5 shrink-0" />
            All stages resolved — review any stage above or finish workout below.
          </div>
          <span className="text-[11px] font-black uppercase tracking-wider">Ready</span>
        </div>
      )}
    </div>
  );
}
