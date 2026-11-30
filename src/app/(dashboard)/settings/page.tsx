"use client";

import { useState, useEffect } from "react";
import { useHistoryStore } from "@/stores/useHistoryStore";
import { useExerciseStore } from "@/stores/useExerciseStore";
import { usePlanStore } from "@/stores/usePlanStore";
import { useBodyStore } from "@/stores/useBodyStore";
import { usePreferencesStore } from "@/stores/usePreferencesStore";
import { useDashboardUser } from "@/components/common/UserContext";
import { WorkoutSessionItem, SessionExerciseItem } from "@/types";
import {
  downloadJSONBackup,
  downloadWorkoutsCSV,
  parseCSV,
} from "@/lib/export/dataHandler";
import { parseAndValidateBackup, RestoreSummary } from "@/lib/export/backupRestore";
import { csvWorkoutRowSchema } from "@/lib/validation/schemas";
import {
  syncWorkoutPlanToSupabase,
  syncCompletedSessionToSupabase,
  syncCustomExerciseToSupabase,
  syncWeightLogToSupabase,
  syncMeasurementToSupabase,
} from "@/lib/sync/supabaseSync";
import { PageHeader, PastelCard } from "@/components/ui/DesignSystem";
import {
  Settings as SettingsIcon,
  Download,
  Upload,
  Bell,
  Sliders,
  Database,
  CheckCircle2,
  FileText,
  FileSpreadsheet,
  ShieldAlert,
  AlertTriangle,
  Loader2,
} from "lucide-react";

export default function SettingsPage() {
  const { userId, displayName: authName } = useDashboardUser();
  const { sessions, deleteHistoricalSession, addCompletedSession } = useHistoryStore();
  const { exercises, addExercise } = useExerciseStore();
  const { plans } = usePlanStore();
  const { weightLogs, bodyMeasurements } = useBodyStore();
  const { preferences, updatePreferences } = usePreferencesStore();

  const [displayName, setDisplayName] = useState(authName);
  const [weightUnit, setWeightUnit] = useState<"kg" | "lb">(preferences.weightUnit);
  const [defaultRest, setDefaultRest] = useState(preferences.defaultRestDuration);
  const [defaultMinReps, setDefaultMinReps] = useState(preferences.defaultRepRangeMin);
  const [defaultMaxReps, setDefaultMaxReps] = useState(preferences.defaultRepRangeMax);
  const [defaultIncrement, setDefaultIncrement] = useState(preferences.defaultProgressionIncrement);
  const [progressionSuggestions, setProgressionSuggestions] = useState(
    preferences.progressionSuggestionsEnabled
  );
  const [timerSound, setTimerSound] = useState(preferences.timerSoundEnabled);
  const [timerVibrate, setTimerVibrate] = useState(preferences.timerVibrateEnabled);
  const [browserNotifications, setBrowserNotifications] = useState(
    preferences.browserNotificationsEnabled
  );
  const [keepScreenAwake, setKeepScreenAwake] = useState(Boolean(preferences.keepScreenAwake));
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    setWeightUnit(preferences.weightUnit);
    setDefaultRest(preferences.defaultRestDuration);
    setDefaultMinReps(preferences.defaultRepRangeMin);
    setDefaultMaxReps(preferences.defaultRepRangeMax);
    setDefaultIncrement(preferences.defaultProgressionIncrement);
    setProgressionSuggestions(preferences.progressionSuggestionsEnabled);
    setTimerSound(preferences.timerSoundEnabled);
    setTimerVibrate(preferences.timerVibrateEnabled);
    setBrowserNotifications(preferences.browserNotificationsEnabled);
    setKeepScreenAwake(Boolean(preferences.keepScreenAwake));
  }, [preferences]);

  const [csvPreview, setCsvPreview] = useState<{
    headers: string[];
    rows: Record<string, string>[];
  } | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  // ── JSON Backup Restore ────────────────────────────────────────────────────
  const [jsonImportStatus, setJsonImportStatus] = useState<{
    type: "idle" | "loading" | "success" | "error";
    message: string;
    summary?: RestoreSummary;
  }>({ type: "idle", message: "" });

  async function handleSavePreferences(e: React.FormEvent) {
    e.preventDefault();
    let allowBrowserNotif = browserNotifications;
    if (allowBrowserNotif && typeof window !== "undefined" && "Notification" in window) {
      if (Notification.permission === "default") {
        const perm = await Notification.requestPermission();
        if (perm !== "granted") allowBrowserNotif = false;
      } else if (Notification.permission === "denied") {
        allowBrowserNotif = false;
      }
      setBrowserNotifications(allowBrowserNotif);
    }

    updatePreferences({
      weightUnit,
      defaultRestDuration: Math.max(15, Number(defaultRest) || 90),
      defaultRepRangeMin: Math.max(1, Number(defaultMinReps) || 8),
      defaultRepRangeMax: Math.max(Number(defaultMinReps) || 1, Number(defaultMaxReps) || 12),
      defaultProgressionIncrement: Math.max(0.5, Number(defaultIncrement) || 2.5),
      progressionSuggestionsEnabled: progressionSuggestions,
      timerSoundEnabled: timerSound,
      timerVibrateEnabled: timerVibrate,
      browserNotificationsEnabled: allowBrowserNotif,
      keepScreenAwake,
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  }

  function handleExportJSON() {
    downloadJSONBackup({
      version: "1.0.0",
      exportedAt: new Date().toISOString(),
      workouts: sessions,
      plans,
      exercises,
      weightLogs,
      measurements: bodyMeasurements,
    });
  }

  async function handleJSONBackupFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    // Reset input so the same file(s) can be re-selected later
    e.target.value = "";

    if (!files.length) return;

    // Validate all files upfront
    for (const file of files) {
      if (!file.name.toLowerCase().endsWith(".json")) {
        setJsonImportStatus({ type: "error", message: `"${file.name}" is not a .json file. Only Liftr JSON backups are supported.` });
        return;
      }
      if (file.size > 20 * 1024 * 1024) {
        setJsonImportStatus({ type: "error", message: `"${file.name}" exceeds the 20 MB limit.` });
        return;
      }
    }

    setJsonImportStatus({
      type: "loading",
      message: files.length > 1 ? `Processing ${files.length} backup files…` : "Reading and validating backup…",
    });

    // Accumulate totals across all files
    let totalWorkoutsRestored = 0;
    let totalWorkoutsSkipped = 0;
    let totalPlansRestored = 0;
    let totalPlansSkipped = 0;
    let totalExercisesRestored = 0;
    let totalExercisesSkipped = 0;
    let totalWeightLogsRestored = 0;
    let totalMeasurementsRestored = 0;
    const allWarnings: string[] = [];

    for (const file of files) {
      const text = await file.text().catch(() => null);
      if (!text) {
        allWarnings.push(`Failed to read "${file.name}". File skipped.`);
        continue;
      }

      let parsed: Awaited<ReturnType<typeof parseAndValidateBackup>>;
      try {
        parsed = parseAndValidateBackup(text, userId);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Invalid backup file.";
        allWarnings.push(`"${file.name}": ${msg}`);
        continue;
      }

      const { data, warnings } = parsed;
      allWarnings.push(...warnings.map((w) => files.length > 1 ? `${file.name}: ${w}` : w));

      // Re-read live Zustand state each iteration so previous imports are reflected
      const currentSessions = useHistoryStore.getState().sessions;
      const currentPlans = usePlanStore.getState().plans;
      const currentExercises = useExerciseStore.getState().exercises;
      const currentWeightLogs = useBodyStore.getState().weightLogs;
      const currentMeasurements = useBodyStore.getState().bodyMeasurements;

      const existingSessionIds = new Set(currentSessions.map((s) => s.id));
      const existingPlanIds = new Set(currentPlans.map((p) => p.id));
      const existingExerciseIds = new Set(currentExercises.map((ex) => ex.id));
      const existingWeightLogIds = new Set(currentWeightLogs.map((w) => w.id));
      const existingMeasurementIds = new Set(currentMeasurements.map((m) => m.id));

      // ── Workout sessions ───────────────────────────────────────────────
      for (const session of data.workouts) {
        if (existingSessionIds.has(session.id)) { totalWorkoutsSkipped++; continue; }
        addCompletedSession({ ...session, userId });
        syncCompletedSessionToSupabase({ ...session, userId }).catch(() => {});
        totalWorkoutsRestored++;
      }

      // ── Workout plans ──────────────────────────────────────────────────
      for (const plan of data.plans) {
        if (existingPlanIds.has(plan.id)) { totalPlansSkipped++; continue; }
        usePlanStore.setState((state) => ({
          plans: [{ ...plan, userId }, ...state.plans],
        }));
        syncWorkoutPlanToSupabase({ ...plan, userId }).catch(() => {});
        totalPlansRestored++;
      }

      // ── Custom exercises ───────────────────────────────────────────────
      for (const ex of data.customExercises) {
        if (existingExerciseIds.has(ex.id)) { totalExercisesSkipped++; continue; }
        useExerciseStore.setState((state) => ({
          exercises: [...state.exercises, { ...ex, isSystem: false }],
        }));
        syncCustomExerciseToSupabase({ ...ex, isSystem: false }).catch(() => {});
        totalExercisesRestored++;
      }

      // ── Weight logs ────────────────────────────────────────────────────
      for (const log of data.weightLogs) {
        if (existingWeightLogIds.has(log.id)) continue;
        useBodyStore.setState((state) => ({
          weightLogs: [{ ...log, userId }, ...state.weightLogs].sort(
            (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
          ),
        }));
        syncWeightLogToSupabase({ ...log, userId }).catch(() => {});
        totalWeightLogsRestored++;
      }

      // ── Body measurements ──────────────────────────────────────────────
      for (const m of data.measurements) {
        if (existingMeasurementIds.has(m.id)) continue;
        useBodyStore.setState((state) => ({
          bodyMeasurements: [{ ...m, userId }, ...state.bodyMeasurements].sort(
            (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
          ),
        }));
        syncMeasurementToSupabase({ ...m, userId }).catch(() => {});
        totalMeasurementsRestored++;
      }
    }

    // Build skipped warnings
    if (totalExercisesSkipped > 0) allWarnings.push(`${totalExercisesSkipped} custom exercise(s) already existed and were skipped.`);
    if (totalWorkoutsSkipped > 0) allWarnings.push(`${totalWorkoutsSkipped} workout session(s) already existed and were skipped.`);
    if (totalPlansSkipped > 0) allWarnings.push(`${totalPlansSkipped} plan(s) already existed and were skipped.`);

    const summary: RestoreSummary = {
      workoutsRestored: totalWorkoutsRestored,
      workoutsSkipped: totalWorkoutsSkipped,
      plansRestored: totalPlansRestored,
      plansSkipped: totalPlansSkipped,
      exercisesRestored: totalExercisesRestored,
      exercisesSkipped: totalExercisesSkipped,
      weightLogsRestored: totalWeightLogsRestored,
      measurementsRestored: totalMeasurementsRestored,
      warnings: allWarnings,
    };

    const restoredParts = [
      totalWorkoutsRestored > 0 && `${totalWorkoutsRestored} workout session(s)`,
      totalPlansRestored > 0 && `${totalPlansRestored} plan(s)`,
      totalExercisesRestored > 0 && `${totalExercisesRestored} custom exercise(s)`,
      totalWeightLogsRestored > 0 && `${totalWeightLogsRestored} weight log(s)`,
      totalMeasurementsRestored > 0 && `${totalMeasurementsRestored} measurement(s)`,
    ].filter(Boolean);

    if (restoredParts.length === 0) {
      setJsonImportStatus({
        type: "error",
        message: "Nothing was imported. All records already exist in this account, or the files contained no importable data.",
        summary,
      });
    } else {
      setJsonImportStatus({
        type: "success",
        message: `Successfully restored: ${restoredParts.join(", ")}.`,
        summary,
      });
    }
  }

  function handleExportCSV() {
    downloadWorkoutsCSV(sessions, exercises);
  }

  function handleCSVFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".csv")) {
      setImportStatus("Only .csv files are supported.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setImportStatus("CSV file exceeds the 5 MB limit.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result;
      if (typeof text === "string") {
        const parsed = parseCSV(text);
        setCsvPreview(parsed);
        setImportStatus(null);
      }
    };
    reader.onerror = () => {
      setImportStatus("Failed to read CSV file. Please verify the file format.");
    };
    reader.readAsText(file);
  }

  function handleConfirmCSVImport() {
    if (!csvPreview || csvPreview.rows.length === 0) return;

    const workoutGroups: Record<string, WorkoutSessionItem> = {};
    const resolvedExercises = new Map(
      exercises.map((ex) => [ex.name.toLowerCase(), ex])
    );

    let skippedInvalidRows = 0;
    csvPreview.rows.forEach((row) => {
      const rawDate = (row["Date"] || row["date"] || new Date().toISOString().split("T")[0]).trim();
      const rawWorkoutName = (row["Workout Name"] || row["workout_name"] || "Imported Workout").trim();
      const rawExName = (row["Exercise Name"] || row["exercise"] || "Imported Exercise").trim();
      const rawWeight = parseFloat(row["Weight (kg)"] || row["weight"] || "0");
      const rawReps = parseInt(row["Reps"] || row["reps"] || "0", 10);

      const parsedRow = csvWorkoutRowSchema.safeParse({
        date: rawDate,
        workoutName: rawWorkoutName,
        exerciseName: rawExName,
        weight: Number.isFinite(rawWeight) ? rawWeight : 0,
        reps: Number.isFinite(rawReps) ? rawReps : 0,
        setNumber: 1,
      });

      if (!parsedRow.success) {
        skippedInvalidRows++;
        return;
      }

      const { date, workoutName, exerciseName: exName, weight, reps } = parsedRow.data;
      const key = `${date}_${workoutName}`;

      if (!workoutGroups[key]) {
        workoutGroups[key] = {
          id: `imported-${crypto.randomUUID()}`,
          userId,
          name: workoutName,
          startedAt: `${date}T10:00:00.000Z`,
          completedAt: `${date}T11:00:00.000Z`,
          durationSeconds: 3600,
          status: "completed",
          totalVolume: 0,
          exercises: [],
        };
      }

      let matchedEx = resolvedExercises.get(exName.toLowerCase());
      if (!matchedEx) {
        matchedEx = addExercise({
          name: exName,
          primaryMuscleGroup: "full_body",
          secondaryMuscleGroups: [],
          equipment: "other",
          weightUnit: "kg",
          defaultRestDuration: 90,
          progressionIncrement: 2.5,
          isFavorite: false,
          description: "Imported via CSV",
        });
        resolvedExercises.set(exName.toLowerCase(), matchedEx);
      }
      const exId = matchedEx.id;

      let sessionEx: SessionExerciseItem | undefined = workoutGroups[key].exercises.find(
        (e) => e.exerciseId === exId
      );
      if (!sessionEx) {
        sessionEx = {
          id: `sex-${crypto.randomUUID()}`,
          sessionId: workoutGroups[key].id,
          exerciseId: exId,
          orderInSession: workoutGroups[key].exercises.length + 1,
          isCompleted: true,
          sets: [],
        };
        workoutGroups[key].exercises.push(sessionEx);
      }

      const parsedSetNum = parseInt(
        row["Set Number"] || row["set"] || String(sessionEx.sets.length + 1),
        10
      );
      const setNum =
        Number.isFinite(parsedSetNum) && parsedSetNum >= 1 && parsedSetNum <= 100
          ? parsedSetNum
          : sessionEx.sets.length + 1;

      sessionEx.sets.push({
        id: `set-${crypto.randomUUID()}`,
        sessionExerciseId: sessionEx.id,
        sessionId: workoutGroups[key].id,
        exerciseId: exId,
        setNumber: setNum,
        setType: "normal",
        weight,
        reps,
        isCompleted: true,
      });

      workoutGroups[key].totalVolume += weight * reps;
    });

    const importedWorkouts = Object.values(workoutGroups);
    importedWorkouts.forEach((w) => addCompletedSession(w));

    setImportStatus(
      skippedInvalidRows > 0
        ? `Imported ${importedWorkouts.length} workout sessions (${skippedInvalidRows} invalid rows skipped).`
        : `Successfully imported ${importedWorkouts.length} workout sessions!`
    );
    setCsvPreview(null);
  }

  function handleClearAllHistory() {
    if (
      confirm(
        "CAUTION: Are you sure you want to erase all workout history logs? This action is permanent and cannot be undone."
      )
    ) {
      sessions.forEach((s) => deleteHistoricalSession(s.id));
      alert("Workout history cleared.");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" />

      {savedSuccess && (
        <PastelCard tone="lime" className="p-4 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>Settings successfully updated and saved locally.</span>
        </PastelCard>
      )}

      <form onSubmit={handleSavePreferences} className="space-y-5">
        <PastelCard tone="white" className="p-5 space-y-4">
          <div className="flex items-center gap-2 font-heading font-extrabold text-base text-[#142746]">
            <Sliders className="w-4 h-4" />
            <span>General Preferences</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#142746] mb-1.5">
                Display Athlete Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] text-sm focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#142746] mb-1.5">
                Preferred Weight Unit
              </label>
              <select
                value={weightUnit}
                onChange={(e) => setWeightUnit(e.target.value as "kg" | "lb")}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] text-xs font-bold cursor-pointer focus:outline-none"
              >
                <option value="kg">Kilograms (kg)</option>
                <option value="lb">Pounds (lb)</option>
              </select>
            </div>
          </div>
        </PastelCard>

        <PastelCard tone="white" className="p-5 space-y-4">
          <div className="flex items-center gap-2 font-heading font-extrabold text-base text-[#142746]">
            <SettingsIcon className="w-4 h-4" />
            <span>Progressive Overload &amp; Rest Engine</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#142746] mb-1.5">
                Default Rest Timer (sec)
              </label>
              <input
                type="number"
                min={15}
                max={600}
                step={15}
                value={defaultRest}
                onChange={(e) => setDefaultRest(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] text-sm font-bold focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#142746] mb-1.5">
                Default Step Increment (kg)
              </label>
              <input
                type="number"
                min={0.5}
                max={10}
                step={0.5}
                value={defaultIncrement}
                onChange={(e) => setDefaultIncrement(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] text-sm font-bold focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#142746] mb-1.5">
                Default Rep Range
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  value={defaultMinReps}
                  onChange={(e) => setDefaultMinReps(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] text-sm text-center font-bold focus:outline-none"
                />
                <span className="font-bold">-</span>
                <input
                  type="number"
                  min={1}
                  value={defaultMaxReps}
                  onChange={(e) => setDefaultMaxReps(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border-[1.5px] border-[#142746] text-[#142746] text-sm text-center font-bold focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="pt-3 flex items-center justify-between gap-4 border-t border-[#142746]/15">
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-[#142746]">
                Transparent Progression Suggestions
              </div>
              <span className="text-xs text-[#8993A5]">
                Automatically calculate target reps and weight increases in Live Workout.
              </span>
            </div>
            <input
              type="checkbox"
              checked={progressionSuggestions}
              onChange={(e) => setProgressionSuggestions(e.target.checked)}
              className="w-5 h-5 shrink-0 rounded border-[#142746] cursor-pointer accent-[#142746]"
            />
          </div>
        </PastelCard>

        <PastelCard tone="white" className="p-5 space-y-4">
          <div className="flex items-center gap-2 font-heading font-extrabold text-base text-[#142746]">
            <Bell className="w-4 h-4" />
            <span>Rest Timer Alarms &amp; Vibration</span>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[#142746]">
                  Audio Alert on Timer Zero
                </div>
                <span className="text-xs text-[#8993A5]">
                  Play audio chime when rest interval ends.
                </span>
              </div>
              <input
                type="checkbox"
                checked={timerSound}
                onChange={(e) => setTimerSound(e.target.checked)}
                className="w-5 h-5 shrink-0 rounded border-[#142746] cursor-pointer accent-[#142746]"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[#142746]">
                  Haptic Vibration on Mobile
                </div>
                <span className="text-xs text-[#8993A5]">
                  Vibrate supported devices when rest time concludes.
                </span>
              </div>
              <input
                type="checkbox"
                checked={timerVibrate}
                onChange={(e) => setTimerVibrate(e.target.checked)}
                className="w-5 h-5 shrink-0 rounded border-[#142746] cursor-pointer accent-[#142746]"
              />
            </div>

            <div className="flex items-center justify-between gap-4 pt-2 border-t border-[#142746]/10">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[#142746]">
                  Browser Rest Complete Notifications
                </div>
                <span className="text-xs text-[#8993A5]">
                  Show a desktop/mobile notification when rest ends while tabbed away.
                </span>
              </div>
              <input
                type="checkbox"
                checked={browserNotifications}
                onChange={(e) => setBrowserNotifications(e.target.checked)}
                className="w-5 h-5 shrink-0 rounded border-[#142746] cursor-pointer accent-[#142746]"
              />
            </div>

            <div className="flex items-center justify-between gap-4 pt-2 border-t border-[#142746]/10">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[#142746]">
                  Keep Screen Awake During Workouts (Wake Lock)
                </div>
                <span className="text-xs text-[#8993A5]">
                  Prevent your screen from dimming or locking while a live workout is active.
                </span>
              </div>
              <input
                type="checkbox"
                checked={keepScreenAwake}
                onChange={(e) => setKeepScreenAwake(e.target.checked)}
                className="w-5 h-5 shrink-0 rounded border-[#142746] cursor-pointer accent-[#142746]"
              />
            </div>
          </div>
        </PastelCard>

        <button
          type="submit"
          className="neo-btn min-h-[44px] px-6 py-3 rounded-xl bg-[#142746] text-white text-xs font-heading font-bold cursor-pointer"
        >
          Save Preferences
        </button>
      </form>

      {/* Data Backup & Import */}
      <PastelCard tone="white" className="p-5 sm:p-6 space-y-5">
        <div>
          <div className="flex items-center gap-2 font-heading font-extrabold text-base text-[#142746]">
            <Database className="w-4 h-4" />
            <span>Import &amp; Export</span>
          </div>
          <p className="text-xs text-[#8993A5] mt-0.5">
            Download backups or import workout logs from CSV.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <PastelCard tone="green" className="p-4 flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center gap-2 font-heading font-extrabold text-sm">
                <FileText className="w-4 h-4" />
                <span>Full JSON Archive</span>
              </div>
              <p className="text-xs text-[#142746]/75 mt-1">
                Download every workout, plan, exercise, weight log, and measurement.
              </p>
            </div>
            <button
              onClick={handleExportJSON}
              className="neo-btn py-2.5 px-4 rounded-xl bg-white text-[#142746] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download Full Backup</span>
            </button>
          </PastelCard>

          <PastelCard tone="lime" className="p-4 flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center gap-2 font-heading font-extrabold text-sm">
                <FileSpreadsheet className="w-4 h-4" />
                <span>Workouts CSV Export</span>
              </div>
              <p className="text-xs text-[#142746]/75 mt-1">
                Export all session logs into tabular CSV format for Excel and Sheets.
              </p>
            </div>
            <button
              onClick={handleExportCSV}
              className="neo-btn py-2.5 px-4 rounded-xl bg-white text-[#142746] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Export Sessions CSV</span>
            </button>
          </PastelCard>
        </div>

        {/* JSON Backup Restore */}
        <div className="p-5 rounded-2xl bg-[#FAF9FD] border-[1.5px] border-[#142746] space-y-4">
          <div>
            <h3 className="text-sm font-heading font-extrabold text-[#142746] flex items-center gap-2">
              <Upload className="w-4 h-4" />
              <span>Restore From JSON Backup</span>
            </h3>
            <p className="text-xs text-[#8993A5] mt-0.5">
              Upload one or more Liftr <code>.json</code> backup files to restore your workouts, plans, exercises, weight logs and measurements. Duplicate records are skipped automatically.
            </p>
          </div>

          {jsonImportStatus.type === "error" && (
            <div className="p-3 rounded-xl bg-red-50 border-[1.5px] border-red-400 text-red-700 text-xs font-semibold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{jsonImportStatus.message}</span>
            </div>
          )}

          {jsonImportStatus.type === "loading" && (
            <div className="p-3 rounded-xl bg-blue-50 border-[1.5px] border-blue-300 text-blue-700 text-xs font-semibold flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>{jsonImportStatus.message}</span>
            </div>
          )}

          {jsonImportStatus.type === "success" && (
            <div className="space-y-2">
              <div className="p-3 rounded-xl bg-[#BDF7B6] border-[1.5px] border-[#142746] text-[#142746] text-xs font-bold flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{jsonImportStatus.message}</span>
              </div>
              {jsonImportStatus.summary && jsonImportStatus.summary.warnings.length > 0 && (
                <div className="p-3 rounded-xl bg-yellow-50 border-[1.5px] border-yellow-400 text-yellow-800 text-xs space-y-1">
                  {jsonImportStatus.summary.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}
              {jsonImportStatus.summary && jsonImportStatus.summary.workoutsSkipped > 0 && (
                <p className="text-xs text-[#8993A5]">
                  {jsonImportStatus.summary.workoutsSkipped} workout session(s) already existed and were skipped.
                </p>
              )}
            </div>
          )}

          <label className="block">
            <span className="sr-only">Upload Liftr JSON backup</span>
            <input
              type="file"
              accept=".json"
              multiple
              disabled={jsonImportStatus.type === "loading"}
              onChange={handleJSONBackupFileUpload}
              className="w-full max-w-full overflow-hidden text-xs font-semibold text-[#142746] file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-[1.5px] file:border-[#142746] file:text-xs file:font-bold file:bg-white file:text-[#142746] hover:file:bg-[#E9FF91] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            />
          </label>

          <p className="text-xs text-[#8993A5]">
            💡 You can select both backup files at once (mobile + PC) — they will be merged together.
          </p>
        </div>

        {/* CSV Import Wizard */}
        <div className="p-5 rounded-2xl bg-[#FAF9FD] border-[1.5px] border-[#142746] space-y-4">
          <div>
            <h3 className="text-sm font-heading font-extrabold text-[#142746] flex items-center gap-2">
              <Upload className="w-4 h-4" />
              <span>Import Workouts From CSV</span>
            </h3>
            <p className="text-xs text-[#8993A5] mt-0.5">
              Upload past records from Strong, Hevy, or custom CSV logs.
            </p>
          </div>

          {importStatus && (
            <div className="p-3 rounded-xl bg-[#BDF7B6] border-[1.5px] border-[#142746] text-[#142746] text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>{importStatus}</span>
            </div>
          )}

          <input
            type="file"
            accept=".csv"
            onChange={handleCSVFileUpload}
            className="w-full max-w-full overflow-hidden text-xs font-semibold text-[#142746] file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-[1.5px] file:border-[#142746] file:text-xs file:font-bold file:bg-white file:text-[#142746] hover:file:bg-[#E9FF91] cursor-pointer"
          />

          {csvPreview && (
            <div className="space-y-3 pt-2">
              <div className="text-xs font-bold text-[#142746]">
                Previewing {csvPreview.rows.length} rows
              </div>

              <div className="overflow-x-auto border-[1.5px] border-[#142746] rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#BDF7B6] border-b border-[#142746] text-[#142746] sticky top-0 font-bold">
                    <tr>
                      {csvPreview.headers.slice(0, 5).map((h) => (
                        <th key={h} className="py-2 px-3">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#142746]/15 bg-white">
                    {csvPreview.rows.slice(0, 4).map((r, i) => (
                      <tr key={i}>
                        {csvPreview.headers.slice(0, 5).map((h) => (
                          <td key={h} className="py-1.5 px-3 text-[#142746]">
                            {r[h] || "—"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <button
                onClick={handleConfirmCSVImport}
                className="neo-btn px-5 py-2.5 rounded-xl bg-[#142746] text-white text-xs font-bold cursor-pointer"
              >
                Confirm &amp; Import {csvPreview.rows.length} Records
              </button>
            </div>
          )}
        </div>

        {/* Danger Zone */}
        <PastelCard tone="coral" className="p-5 space-y-3">
          <div className="flex items-center gap-2 font-heading font-extrabold text-sm text-[#142746]">
            <ShieldAlert className="w-4 h-4" />
            <span>Danger Zone</span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-extrabold text-[#142746]">Clear Workout History</div>
              <span className="text-xs text-[#142746]/80">
                Removes all completed sessions. Plans and exercises remain intact.
              </span>
            </div>
            <button
              onClick={handleClearAllHistory}
              className="neo-btn px-4 py-2 rounded-xl bg-[#142746] text-white text-xs font-bold cursor-pointer"
            >
              Clear Sessions
            </button>
          </div>
        </PastelCard>
      </PastelCard>
    </div>
  );
}
