import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { UserPreferences } from "@/types";
import { APP_FALLBACK_CONFIG } from "@/lib/config/exerciseConfig";
import { syncPreferencesToSupabase } from "@/lib/sync/supabaseSync";

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  id: "prefs-default",
  userId: "",
  weightUnit: "kg",
  dateFormat: "YYYY-MM-DD",
  timeZone: "UTC",
  defaultRestDuration: APP_FALLBACK_CONFIG.restDuration,
  defaultRepRangeMin: APP_FALLBACK_CONFIG.minReps,
  defaultRepRangeMax: APP_FALLBACK_CONFIG.maxReps,
  defaultProgressionIncrement: APP_FALLBACK_CONFIG.progressionIncrement,
  progressionSuggestionsEnabled: true,
  timerSoundEnabled: true,
  timerVibrateEnabled: true,
  browserNotificationsEnabled: false,
  keepScreenAwake: false,
};

interface PreferencesStore {
  preferences: UserPreferences;
  updatePreferences: (updates: Partial<UserPreferences>) => void;
  setPreferences: (prefs: UserPreferences) => void;
  resetPreferences: () => void;
}

export const usePreferencesStore = create<PreferencesStore>()(
  persist(
    (set, get) => ({
      preferences: DEFAULT_USER_PREFERENCES,

      updatePreferences: (updates) => {
        const nextPrefs: UserPreferences = {
          ...get().preferences,
          ...updates,
        };
        set({ preferences: nextPrefs });

        syncPreferencesToSupabase(nextPrefs).catch((err) =>
          console.error("Failed to sync user_preferences to Supabase:", err)
        );
      },

      setPreferences: (prefs) => {
        set({ preferences: prefs });
      },

      resetPreferences: () => {
        set({ preferences: DEFAULT_USER_PREFERENCES });
      },
    }),
    {
      name: "liftr-preferences-storage",
      version: 1,
      storage: createJSONStorage(() => localStorage),
    }
  )
);
