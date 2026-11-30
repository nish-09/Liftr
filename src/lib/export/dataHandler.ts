import {
  WorkoutSessionItem,
  SessionExerciseItem,
  SetLogItem,
  Exercise,
  ExerciseLoadingType,
  WeightLogItem,
  BodyMeasurementItem,
  WorkoutPlanItem,
} from "@/types";
import { resolveExerciseLoadingType } from "@/lib/config/exerciseConfig";
import { MAX_CSV_IMPORT_ROWS } from "@/lib/validation/schemas";

const FORBIDDEN_RECORD_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function triggerBlobDownload(content: string, mimeType: string, filename: string) {
  const blob = new Blob([content], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const downloadAnchor = document.createElement("a");
  downloadAnchor.setAttribute("href", objectUrl);
  downloadAnchor.setAttribute("download", filename);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export interface FullBackupData {
  version: string;
  exportedAt: string;
  workouts: WorkoutSessionItem[];
  plans: WorkoutPlanItem[];
  exercises: Exercise[];
  weightLogs: WeightLogItem[];
  measurements: BodyMeasurementItem[];
}

/**
 * Generates and downloads a complete JSON backup of the user's data
 */
export function downloadJSONBackup(data: FullBackupData) {
  triggerBlobDownload(
    JSON.stringify(data, null, 2),
    "application/json;charset=utf-8",
    `liftr-backup-${new Date().toISOString().split("T")[0]}.json`
  );
}

/**
 * Generates and downloads a CSV export of workout sessions
 */
export function downloadWorkoutsCSV(sessions: WorkoutSessionItem[], exercises: Exercise[]) {
  const headers = [
    "Date",
    "Workout Name",
    "Exercise Name",
    "Muscle Group",
    "Equipment",
    "Set Number",
    "Set Type",
    "Weight (kg)",
    "Reps",
    "Volume (kg)",
    "Completed",
    "Notes",
  ];

  const rows: string[] = [headers.join(",")];

  sessions.forEach((sess) => {
    const dateStr = sess.completedAt || sess.startedAt;
    sess.exercises.forEach((ex) => {
      const exMeta = exercises.find((e) => e.id === ex.exerciseId) || ex.exercise;
      const loadingType = resolveExerciseLoadingType(exMeta);
      ex.sets.forEach((s) => {
        const displayW =
          loadingType === "bodyweight"
            ? "BW"
            : loadingType === "assisted"
            ? `${s.weight} (assist)`
            : s.weight;
        const row = [
          escapeCSVCell(dateStr.split("T")[0]),
          escapeCSVCell(sess.name),
          escapeCSVCell(exMeta?.name || "Exercise"),
          escapeCSVCell(exMeta?.primaryMuscleGroup || ""),
          escapeCSVCell(exMeta?.equipment || ""),
          escapeCSVCell(s.setNumber),
          escapeCSVCell(s.setType),
          escapeCSVCell(displayW),
          escapeCSVCell(s.reps),
          escapeCSVCell(loadingType === "bodyweight" ? "0" : (s.weight * s.reps).toFixed(1)),
          escapeCSVCell(s.isCompleted ? "Yes" : "No"),
          escapeCSVCell(s.notes || ""),
        ];
        rows.push(row.join(","));
      });
    });
  });

  triggerBlobDownload(
    rows.join("\n"),
    "text/csv;charset=utf-8",
    `liftr-workouts-${new Date().toISOString().split("T")[0]}.csv`
  );
}

/**
 * Simple robust CSV Parser with column preview
 */
export function parseCSV(csvText: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = csvText.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };

  // Split headers handling quotes
  const parseLine = (line: string): string[] => {
    const result: string[] = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === "," && !inQuotes) {
        result.push(current.trim().replace(/^"|"$/g, ""));
        current = "";
      } else {
        current += char;
      }
    }
    result.push(current.trim().replace(/^"|"$/g, ""));
    return result;
  };

  const headers = parseLine(lines[0]).map((h) => h.slice(0, 120));
  const rows: Record<string, string>[] = [];
  const rowCap = Math.min(lines.length, MAX_CSV_IMPORT_ROWS + 1);

  for (let i = 1; i < rowCap; i++) {
    const values = parseLine(lines[i]);
    if (values.length >= headers.length) {
      const rowObj: Record<string, string> = {};
      headers.forEach((h, idx) => {
        if (!h || FORBIDDEN_RECORD_KEYS.has(h)) return;
        rowObj[h] = (values[idx] || "").slice(0, 1000);
      });
      rows.push(rowObj);
    }
  }

  return { headers: headers.filter((h) => h && !FORBIDDEN_RECORD_KEYS.has(h)), rows };
}

const SET_ORDINAL_LABELS = [
  "First Set Reps",
  "Second Set Reps",
  "Third Set Reps",
  "Fourth Set Reps",
  "Fifth Set Reps",
  "Sixth Set Reps",
  "Seventh Set Reps",
  "Eighth Set Reps",
];

/**
 * Returns the spreadsheet column header for the Nth working set (0-indexed).
 */
export function getSetColumnLabel(index: number): string {
  return SET_ORDINAL_LABELS[index] || `Set ${index + 1} Reps`;
}

/**
 * Returns working sets for an exercise row, falling back to all sets if only warmups exist.
 */
export function getWorkingSets(sessionEx: SessionExerciseItem): SetLogItem[] {
  const nonWarmups = sessionEx.sets.filter((s) => s.setType !== "warmup");
  return nonWarmups.length > 0 ? nonWarmups : sessionEx.sets;
}

/**
 * Resolves a concise DAY N label for a historical session block.
 */
export function getSessionDayLabel(
  session: WorkoutSessionItem,
  fallbackDayNumber: number,
  plans: WorkoutPlanItem[]
): string {
  const nameMatch = session.name.match(/\bday\s*(\d+)\b/i);
  if (nameMatch) {
    return `DAY ${nameMatch[1]}`;
  }
  if (session.planDayId) {
    for (const plan of plans) {
      const matchedDay = plan.days.find((d) => d.id === session.planDayId);
      if (matchedDay) {
        return `DAY ${matchedDay.dayNumber}`;
      }
    }
  }
  return `DAY ${fallbackDayNumber}`;
}

/**
 * Formats working weight(s) for the spreadsheet Weight column.
 */
export function formatSheetWeight(
  sets: SetLogItem[],
  loadingType?: ExerciseLoadingType
): string {
  if (loadingType === "bodyweight") {
    return "BW";
  }
  const weighted = sets.filter((s) => (s.weight || 0) > 0);
  if (weighted.length === 0) {
    if (loadingType === "weighted_bodyweight") return "BW";
    if (loadingType === "assisted") return "0 assist";
    return "";
  }
  const uniqueWeights = Array.from(new Set(weighted.map((s) => s.weight)));
  const raw =
    uniqueWeights.length === 1
      ? String(uniqueWeights[0])
      : sets.map((s) => s.weight || 0).join(" / ");

  if (loadingType === "weighted_bodyweight") return `+${raw}`;
  if (loadingType === "assisted") return `-${raw} assist`;
  return raw;
}

function escapeCSVCell(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return "";
  let str = String(val);
  // Neutralize spreadsheet formula injection even when preceded by whitespace/NBSP
  if (/^(?:[\s\u00A0]*)[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports workout sessions in the exact multi-day spreadsheet CSV format.
 */
export function downloadWorkoutSheetCSV(
  sessions: WorkoutSessionItem[],
  exercises: Exercise[],
  plans: WorkoutPlanItem[]
) {
  let maxSetCols = 3;
  sessions.forEach((sess) => {
    sess.exercises.forEach((ex) => {
      const workingCount = getWorkingSets(ex).length;
      if (workingCount > maxSetCols) maxSetCols = workingCount;
    });
  });

  const setHeaders = Array.from({ length: maxSetCols }, (_, i) => getSetColumnLabel(i));
  const lines: string[] = [];

  sessions.forEach((sess, idx) => {
    if (idx > 0) {
      lines.push(",".repeat(6 + maxSetCols));
    }

    const dayLabel = getSessionDayLabel(sess, idx + 1, plans);
    lines.push(
      [
        dayLabel,
        "Exercise",
        "Sets",
        "Reps",
        "Rest (Seconds)",
        "Weight",
        ...setHeaders,
        "Note",
      ]
        .map(escapeCSVCell)
        .join(",")
    );

    const matchedPlan = sess.planId ? plans.find((p) => p.id === sess.planId) : undefined;
    const matchedPlanDay =
      matchedPlan && sess.planDayId
        ? matchedPlan.days.find((d) => d.id === sess.planDayId)
        : undefined;

    sess.exercises.forEach((sessionEx) => {
      const exMeta = exercises.find((e) => e.id === sessionEx.exerciseId) || sessionEx.exercise;
      const planEx = matchedPlanDay?.exercises.find((pe) => pe.exerciseId === sessionEx.exerciseId);
      const workingSets = getWorkingSets(sessionEx);

      const targetReps =
        sessionEx.targetReps ?? workingSets[0]?.targetReps ?? planEx?.maxReps ?? "";
      const restSeconds =
        sessionEx.restDuration ?? planEx?.restDuration ?? exMeta?.defaultRestDuration ?? 120;
      const weightDisplay = formatSheetWeight(workingSets);

      const setCells = Array.from({ length: maxSetCols }, (_, sIdx) => {
        const s = workingSets[sIdx];
        if (!s) return "";
        if (!s.isCompleted && (s.reps || 0) === 0) return "";
        return s.reps;
      });

      lines.push(
        [
          "",
          exMeta?.name || "Exercise",
          workingSets.length || "",
          targetReps,
          restSeconds,
          weightDisplay,
          ...setCells,
          sessionEx.notes || "",
        ]
          .map(escapeCSVCell)
          .join(",")
      );
    });
  });

  triggerBlobDownload(
    lines.join("\n"),
    "text/csv;charset=utf-8",
    `liftr-workout-history-sheet-${new Date().toISOString().split("T")[0]}.csv`
  );
}

export interface ParsedSheetExerciseRow {
  name: string;
  targetSets: number;
  targetReps: number;
  restDuration: number;
  weight: number;
  setReps: (number | null)[];
  note: string;
}

export interface ParsedSheetDayBlock {
  dayLabel: string;
  exercises: ParsedSheetExerciseRow[];
}

function splitCSVRow(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parses a multi-day workout sheet CSV (DAY 1, Exercise, Sets, Reps, Rest (Seconds), Weight, First Set Reps..., Note).
 */
export function parseWorkoutSheetCSV(csvText: string): ParsedSheetDayBlock[] {
  const lines = csvText.split(/\r?\n/).slice(0, MAX_CSV_IMPORT_ROWS + 50);
  const blocks: ParsedSheetDayBlock[] = [];
  let currentBlock: ParsedSheetDayBlock | null = null;
  let colMap: {
    exercise: number;
    sets: number;
    reps: number;
    rest: number;
    weight: number;
    setCols: number[];
    note: number;
  } | null = null;

  for (const rawLine of lines) {
    if (!rawLine.trim()) continue;
    const cells = splitCSVRow(rawLine);
    const nonEmptyCount = cells.filter((c) => c.length > 0).length;
    if (nonEmptyCount === 0) continue;

    // Detect header row (e.g., DAY 1, Exercise, Sets, Reps, ...)
    const exerciseHeaderIdx = cells.findIndex((c) => c.toLowerCase() === "exercise");
    if (exerciseHeaderIdx !== -1) {
      const dayLabel = cells[0] || `DAY ${blocks.length + 1}`;
      const lowerCells = cells.map((c) => c.toLowerCase());
      const setCols: number[] = [];
      lowerCells.forEach((c, idx) => {
        if (c.includes("set reps") || /^set\s*\d+/.test(c)) {
          setCols.push(idx);
        }
      });

      colMap = {
        exercise: exerciseHeaderIdx,
        sets: lowerCells.findIndex((c) => c === "sets"),
        reps: lowerCells.findIndex((c) => c === "reps"),
        rest: lowerCells.findIndex((c) => c.startsWith("rest")),
        weight: lowerCells.findIndex((c) => c === "weight"),
        setCols,
        note: lowerCells.findIndex((c) => c.startsWith("note")),
      };

      currentBlock = { dayLabel, exercises: [] };
      blocks.push(currentBlock);
      continue;
    }

    if (!currentBlock || !colMap) continue;
    const exName = cells[colMap.exercise] || "";
    if (!exName) continue;

    const setsNum = colMap.sets >= 0 ? parseInt(cells[colMap.sets] || "", 10) || 3 : 3;
    const targetRepsNum = colMap.reps >= 0 ? parseInt(cells[colMap.reps] || "", 10) || 12 : 12;
    const restNum = colMap.rest >= 0 ? parseInt(cells[colMap.rest] || "", 10) || 120 : 120;
    const weightNum = colMap.weight >= 0 ? parseFloat(cells[colMap.weight] || "") || 0 : 0;
    const noteText = colMap.note >= 0 ? cells[colMap.note] || "" : "";

    const setReps: (number | null)[] = colMap.setCols.map((idx) => {
      const raw = cells[idx];
      if (!raw) return null;
      const parsed = parseInt(raw, 10);
      return Number.isNaN(parsed) ? null : parsed;
    });

    currentBlock.exercises.push({
      name: exName,
      targetSets: Math.max(setsNum, setReps.filter((r) => r !== null).length || setsNum),
      targetReps: targetRepsNum,
      restDuration: restNum,
      weight: weightNum,
      setReps,
      note: noteText,
    });
  }

  return blocks.filter((b) => b.exercises.length > 0);
}
