import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { getActiveClientUserId } from "@/lib/offline/db";
import { WaterLogItem, WaterTarget } from "@/types";
import {
  deleteWaterLogFromSupabase,
  syncWaterLogToSupabase,
  syncWaterTargetToSupabase,
} from "@/lib/sync/nutritionSync";

export const DEFAULT_WATER_TARGET_ML = 3000;

interface WaterStore {
  waterLogs: WaterLogItem[];
  dailyTargetMl: number;

  addWaterLog: (amountMl: number, logDate: string, notes?: string | null) => WaterLogItem;
  updateWaterLog: (id: string, updates: { amountMl?: number; notes?: string | null }) => void;
  deleteWaterLog: (id: string) => void;
  setDailyWaterTarget: (targetMl: number) => void;

  getWaterForDate: (logDate: string) => WaterLogItem[];
  getTotalWaterMlForDate: (logDate: string) => number;
}

export const useWaterStore = create<WaterStore>()(
  persist(
    (set, get) => ({
      waterLogs: [],
      dailyTargetMl: DEFAULT_WATER_TARGET_ML,

      addWaterLog: (amountMl, logDate, notes) => {
        const userId = getActiveClientUserId();
        const safeAmount = Math.max(10, Math.min(10000, Math.round(amountMl)));
        const nowIso = new Date().toISOString();

        const newLog: WaterLogItem = {
          id: crypto.randomUUID(),
          userId,
          logDate,
          amountMl: safeAmount,
          loggedAt: nowIso,
          notes: notes || null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        set((state) => ({
          waterLogs: [newLog, ...state.waterLogs].sort(
            (a, b) => new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime()
          ),
        }));

        void syncWaterLogToSupabase(newLog);
        return newLog;
      },

      updateWaterLog: (id, updates) => {
        const existing = get().waterLogs.find((w) => w.id === id);
        if (!existing) return;

        const updated: WaterLogItem = {
          ...existing,
          ...updates,
          amountMl:
            updates.amountMl !== undefined
              ? Math.max(10, Math.min(10000, Math.round(updates.amountMl)))
              : existing.amountMl,
          updatedAt: new Date().toISOString(),
        };

        set((state) => ({
          waterLogs: state.waterLogs.map((w) => (w.id === id ? updated : w)),
        }));
        void syncWaterLogToSupabase(updated);
      },

      deleteWaterLog: (id) => {
        const userId = getActiveClientUserId();
        set((state) => ({
          waterLogs: state.waterLogs.filter((w) => w.id !== id),
        }));
        void deleteWaterLogFromSupabase(id, userId);
      },

      setDailyWaterTarget: (targetMl) => {
        const userId = getActiveClientUserId();
        const safeTarget = Math.max(250, Math.min(15000, Math.round(targetMl)));
        set({ dailyTargetMl: safeTarget });

        const targetPayload: WaterTarget = {
          id: `water-target-${userId || "local"}`,
          userId,
          dailyTargetMl: safeTarget,
          updatedAt: new Date().toISOString(),
        };
        void syncWaterTargetToSupabase(targetPayload);
      },

      getWaterForDate: (logDate) => {
        return get().waterLogs.filter((w) => w.logDate === logDate);
      },

      getTotalWaterMlForDate: (logDate) => {
        return get()
          .waterLogs.filter((w) => w.logDate === logDate)
          .reduce((sum, w) => sum + w.amountMl, 0);
      },
    }),
    {
      name: "liftr-water-storage",
      version: 1,
      storage: createJSONStorage(() => localStorage),
    }
  )
);
