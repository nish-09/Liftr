"use client";

import React from "react";
import { Check, SkipForward, Flame, Dumbbell, Wind, Trophy, ArrowLeft, Flag } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkoutSessionItem } from "@/types";
import { summarizeSessionStages } from "@/lib/workout/lifecycle";

function formatSummaryDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}

interface ReadyToFinishViewProps {
  session: WorkoutSessionItem;
  weightUnit: string;
  onReviewStage: (stage: "warmup" | "main" | "mobility") => void;
  onConfirmFinish: () => void;
}

export function ReadyToFinishView({
  session,
  weightUnit,
  onReviewStage,
  onConfirmFinish,
}: ReadyToFinishViewProps) {
  const summary = summarizeSessionStages(session);

  return (
    <div className="rounded-[26px] bg-white border border-[#142746]/15 p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#BDF7B6] text-[#142746] text-[10px] font-black uppercase tracking-wider">
            <Flag className="h-3 w-3" /> All Stages Resolved
          </div>
          <h2 className="text-2xl font-extrabold text-[#142746] mt-2">
            Ready to Finish Workout
          </h2>
          <p className="text-xs font-medium text-[#8993A5]">
            Total elapsed time:{" "}
            <span className="font-mono font-bold text-[#142746]">
              {formatSummaryDuration(summary.durations.totalSeconds)}
            </span>{" "}
            &bull; Main working volume stays completely isolated from warm-up &amp; mobility.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Warm-up Card */}
        <div className="p-4 rounded-2xl bg-[#F2FA91]/35 border border-[#142746]/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-black uppercase text-[#142746]">
              <Flame className="h-4 w-4" /> Warm-up
            </span>
            <span
              className={cn(
                "px-2 py-0.5 rounded-full text-[10px] font-black uppercase",
                summary.warmupStatus === "completed"
                  ? "bg-[#BDF7B6] text-[#142746]"
                  : "bg-white text-[#8993A5] border border-gray-200"
              )}
            >
              {summary.warmupStatus}
            </span>
          </div>
          <div className="text-lg font-extrabold text-[#142746]">
            {summary.warmupStatus === "skipped"
              ? "Skipped"
              : `${summary.warmupCompletedExercises}/${summary.warmupTotalExercises} drills`}
          </div>
          <div className="text-xs font-semibold text-[#8993A5]">
            Duration: {formatSummaryDuration(summary.durations.warmupSeconds)}
          </div>
          <button
            type="button"
            onClick={() => onReviewStage("warmup")}
            className="text-xs font-extrabold text-[#142746] underline cursor-pointer"
          >
            Review Warm-up
          </button>
        </div>

        {/* Main Workout Card */}
        <div className="p-4 rounded-2xl bg-[#E9FF91]/35 border border-[#142746]/15 space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-black uppercase text-[#142746]">
              <Dumbbell className="h-4 w-4" /> Main Workout
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#142746] text-[#E9FF91] text-[10px] font-black uppercase">
              {summary.mainStatus}
            </span>
          </div>
          <div className="text-lg font-extrabold text-[#142746]">
            {summary.mainCompletedSets}/{summary.mainTotalSets} sets &bull;{" "}
            {summary.mainWorkingVolume.toLocaleString()} {weightUnit}
          </div>
          <div className="text-xs font-semibold text-[#8993A5]">
            Duration: {formatSummaryDuration(summary.durations.mainSeconds)}
          </div>
          <button
            type="button"
            onClick={() => onReviewStage("main")}
            className="text-xs font-extrabold text-[#142746] underline cursor-pointer"
          >
            Review Main Sets
          </button>
        </div>

        {/* Mobility Card */}
        <div className="p-4 rounded-2xl bg-[#BDF7B6]/35 border border-[#142746]/10 space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-black uppercase text-[#142746]">
              <Wind className="h-4 w-4" /> Mobility
            </span>
            <span
              className={cn(
                "px-2 py-0.5 rounded-full text-[10px] font-black uppercase",
                summary.mobilityStatus === "completed"
                  ? "bg-[#BDF7B6] text-[#142746]"
                  : "bg-white text-[#8993A5] border border-gray-200"
              )}
            >
              {summary.mobilityStatus}
            </span>
          </div>
          <div className="text-lg font-extrabold text-[#142746]">
            {summary.mobilityStatus === "skipped"
              ? "Skipped"
              : `${summary.mobilityCompletedExercises}/${summary.mobilityTotalExercises} stretches`}
          </div>
          <div className="text-xs font-semibold text-[#8993A5]">
            Duration: {formatSummaryDuration(summary.durations.mobilitySeconds)}
          </div>
          <button
            type="button"
            onClick={() => onReviewStage("mobility")}
            className="text-xs font-extrabold text-[#142746] underline cursor-pointer"
          >
            Review Mobility
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-100">
        <button
          type="button"
          onClick={() => onReviewStage("mobility")}
          className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-[#142746] hover:bg-gray-50 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Mobility
        </button>

        <button
          type="button"
          onClick={onConfirmFinish}
          className="flex items-center gap-2 px-6 py-3 rounded-xl bg-[#142746] text-[#E9FF91] text-sm font-extrabold hover:bg-[#1e3a66] cursor-pointer shadow-md"
        >
          <Check className="h-4 w-4" />
          Finish &amp; Save Workout
        </button>
      </div>
    </div>
  );
}

interface WorkoutSummaryModalProps {
  session: WorkoutSessionItem | null;
  weightUnit: string;
  onClose: () => void;
}

export function WorkoutSummaryModal({
  session,
  weightUnit,
  onClose,
}: WorkoutSummaryModalProps) {
  if (!session) return null;

  const summary = summarizeSessionStages(session);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg bg-white rounded-[28px] p-6 sm:p-7 border border-[#142746]/15 shadow-2xl space-y-5 animate-in zoom-in-95">
        <div className="text-center space-y-2">
          <div className="h-14 w-14 rounded-2xl bg-[#E9FF91] border border-[#142746]/15 flex items-center justify-center mx-auto text-[#142746]">
            <Trophy className="h-7 w-7" />
          </div>
          <h2 className="text-2xl font-extrabold text-[#142746]">Workout Complete!</h2>
          <p className="text-xs font-semibold text-[#8993A5]">
            {session.name} &bull; Total {formatSummaryDuration(summary.durations.totalSeconds)}
          </p>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#F2FA91]/35 border border-[#142746]/10">
            <div className="flex items-center gap-2.5">
              <Flame className="h-4 w-4 text-[#142746]" />
              <div>
                <div className="text-xs font-extrabold text-[#142746]">Warm-up</div>
                <div className="text-[11px] font-semibold text-[#8993A5]">
                  {summary.warmupStatus === "skipped"
                    ? "Explicitly skipped"
                    : `${summary.warmupCompletedExercises}/${summary.warmupTotalExercises} exercises (${summary.warmupCompletedSets} sets)`}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-mono font-bold text-[#142746]">
                {formatSummaryDuration(summary.durations.warmupSeconds)}
              </div>
              <div className="text-[10px] font-black uppercase text-[#142746]/70">
                {summary.warmupStatus === "skipped" ? (
                  <span className="inline-flex items-center gap-0.5">
                    <SkipForward className="h-2.5 w-2.5" /> Skipped
                  </span>
                ) : (
                  "Completed"
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#E9FF91]/45 border border-[#142746]/15">
            <div className="flex items-center gap-2.5">
              <Dumbbell className="h-4 w-4 text-[#142746]" />
              <div>
                <div className="text-xs font-extrabold text-[#142746]">Main Workout</div>
                <div className="text-[11px] font-semibold text-[#8993A5]">
                  {summary.mainCompletedSets} working sets &bull;{" "}
                  {summary.mainWorkingVolume.toLocaleString()} {weightUnit} volume
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-mono font-bold text-[#142746]">
                {formatSummaryDuration(summary.durations.mainSeconds)}
              </div>
              <div className="text-[10px] font-black uppercase text-[#142746]">Working Sets</div>
            </div>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[#BDF7B6]/40 border border-[#142746]/10">
            <div className="flex items-center gap-2.5">
              <Wind className="h-4 w-4 text-[#142746]" />
              <div>
                <div className="text-xs font-extrabold text-[#142746]">Mobility / Cool-down</div>
                <div className="text-[11px] font-semibold text-[#8993A5]">
                  {summary.mobilityStatus === "skipped"
                    ? "Explicitly skipped"
                    : `${summary.mobilityCompletedExercises}/${summary.mobilityTotalExercises} stretches (${summary.mobilityCompletedSets} logs)`}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-mono font-bold text-[#142746]">
                {formatSummaryDuration(summary.durations.mobilitySeconds)}
              </div>
              <div className="text-[10px] font-black uppercase text-[#142746]/70">
                {summary.mobilityStatus === "skipped" ? (
                  <span className="inline-flex items-center gap-0.5">
                    <SkipForward className="h-2.5 w-2.5" /> Skipped
                  </span>
                ) : (
                  "Completed"
                )}
              </div>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-3.5 rounded-2xl bg-[#142746] text-[#E9FF91] text-sm font-extrabold hover:bg-[#1e3a66] cursor-pointer"
        >
          Done &amp; Return to Workouts
        </button>
      </div>
    </div>
  );
}
