import type { BrsData, BrsThresholds } from "../../electron/types";

export const SESSION_RESULTS = [
  { value: "AUTO", label: "Автомат", short: "Автомат" },
  { value: "CREDIT", label: "Зачёт", short: "Зачёт" },
  { value: "PASSED", label: "Сдано", short: "Сдано" },
] as const;

export type SessionResult = (typeof SESSION_RESULTS)[number]["value"];

export function isSessionResult(v: unknown): v is SessionResult {
  return v === "AUTO" || v === "CREDIT" || v === "PASSED";
}

export function isSubjectClosed(s: { sessionResult?: string | null }): boolean {
  return isSessionResult(s.sessionResult);
}

export function sessionBadgeText(result: string | null | undefined, grade?: number | null): string | null {
  if (!isSessionResult(result)) return null;
  const meta = SESSION_RESULTS.find((r) => r.value === result)!;
  if (grade && grade >= 2 && grade <= 5) return `${meta.short} · ${grade}`;
  return meta.short;
}

export function roundPoints(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatPoints(n: number): string {
  const r = roundPoints(n);
  return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/\.?0+$/, "");
}

export function isPhysicsSubject(name: string): boolean {
  return /физик/i.test(name);
}

export function defaultBrs(): BrsData {
  return {
    enabled: true,
    maxTotal: 100,
    thresholds: {
      credit: null,
      grade3: 60,
      grade4: 75,
      grade5: 85,
    },
    entries: [],
  };
}

export interface BrsMilestone {
  key: "credit" | "grade3" | "grade4" | "grade5";
  label: string;
  short: string;
  min: number;
}

export function brsMilestones(thresholds: BrsThresholds): BrsMilestone[] {
  const list: BrsMilestone[] = [];
  if (thresholds.credit != null && thresholds.credit > 0) list.push({ key: "credit", label: "Зачёт / допуск", short: "Зачёт", min: thresholds.credit });
  if (thresholds.grade3 != null && thresholds.grade3 > 0) list.push({ key: "grade3", label: "Оценка «3»", short: "3", min: thresholds.grade3 });
  if (thresholds.grade4 != null && thresholds.grade4 > 0) list.push({ key: "grade4", label: "Оценка «4»", short: "4", min: thresholds.grade4 });
  if (thresholds.grade5 != null && thresholds.grade5 > 0) list.push({ key: "grade5", label: "Оценка «5»", short: "5", min: thresholds.grade5 });
  return list.sort((a, b) => a.min - b.min);
}

export function brsSummary(brs: BrsData) {
  const total = roundPoints(brs.entries.reduce((sum, e) => sum + e.points, 0));
  const maxTotal = Math.max(1, brs.maxTotal);
  const percent = Math.max(0, Math.min(100, Math.round((total / maxTotal) * 100)));
  const milestones = brsMilestones(brs.thresholds);

  let currentGrade: number | "CREDIT" | null = null;
  let currentLabel = "Нет границ";
  let passed = false;

  const { grade5, grade4, grade3, credit } = brs.thresholds;
  if (grade5 != null && total >= grade5) {
    currentGrade = 5;
    currentLabel = "Отлично (5)";
    passed = true;
  } else if (grade4 != null && total >= grade4) {
    currentGrade = 4;
    currentLabel = "Хорошо (4)";
    passed = true;
  } else if (grade3 != null && total >= grade3) {
    currentGrade = 3;
    currentLabel = "Удовл. (3)";
    passed = true;
  } else if (credit != null && total >= credit) {
    currentGrade = "CREDIT";
    currentLabel = "Зачёт / допуск";
    passed = true;
  } else if (milestones.length > 0) {
    currentGrade = 2;
    currentLabel = `Ниже порога (${milestones[0].short})`;
    passed = false;
  }

  const next = milestones.find((m) => total < m.min) ?? null;
  const nextMilestone = next ? { label: next.label, short: next.short, min: next.min, remaining: roundPoints(next.min - total) } : null;

  return { total, maxTotal, percent, currentLabel, currentGrade, passed, nextMilestone, milestones };
}
