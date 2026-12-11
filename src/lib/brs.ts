/**
 * БРС (балльно-рейтинговая система) предмета.
 * Чистые функции — используются в UI, серверных действиях и ИИ-ассистенте.
 */

export type BrsThresholds = {
  credit?: number | null;
  grade3?: number | null;
  grade4?: number | null;
  grade5?: number | null;
};

export type BrsEntry = {
  id: string;
  title: string;
  points: number;
  maxPoints?: number | null;
  date?: string | null;
  note?: string | null;
};

export type BrsData = {
  enabled: boolean;
  maxTotal: number;
  thresholds: BrsThresholds;
  entries: BrsEntry[];
};

export type BrsMilestone = {
  key: "credit" | "grade3" | "grade4" | "grade5";
  label: string;
  short: string;
  min: number;
};

export type BrsSummary = {
  total: number;
  maxTotal: number;
  percent: number;
  currentLabel: string;
  currentGrade: number | "CREDIT" | null;
  passed: boolean;
  nextMilestone: { label: string; short: string; min: number; remaining: number } | null;
  milestones: BrsMilestone[];
};

export function roundPoints(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatPoints(n: number): string {
  const r = roundPoints(n);
  return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/\.?0+$/, "");
}

/** Определяет, относится ли предмет к физике (для неё БРС доступен сразу без отдельного включения) */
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

function optNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 10000 ? roundPoints(n) : null;
}

export function parseBrs(raw: unknown): BrsData | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const enabled = Boolean(obj.enabled);
  const maxRaw = Number(obj.maxTotal);
  const maxTotal = Number.isFinite(maxRaw) && maxRaw > 0 && maxRaw <= 10000 ? roundPoints(maxRaw) : 100;
  const tRaw = (obj.thresholds && typeof obj.thresholds === "object" ? obj.thresholds : {}) as Record<string, unknown>;
  const thresholds: BrsThresholds = {
    credit: optNum(tRaw.credit),
    grade3: optNum(tRaw.grade3),
    grade4: optNum(tRaw.grade4),
    grade5: optNum(tRaw.grade5),
  };
  const entriesRaw = Array.isArray(obj.entries) ? obj.entries : [];
  const entries: BrsEntry[] = [];
  for (let i = 0; i < entriesRaw.length; i++) {
    const e = entriesRaw[i];
    if (!e || typeof e !== "object") continue;
    const r = e as Record<string, unknown>;
    const title = typeof r.title === "string" ? r.title.trim().slice(0, 120) : "";
    const points = Number(r.points);
    if (!title || !Number.isFinite(points)) continue;
    const maxPoints = optNum(r.maxPoints);
    const date = typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : null;
    const note = typeof r.note === "string" && r.note.trim() ? r.note.trim().slice(0, 300) : null;
    const id = typeof r.id === "string" && r.id.trim() ? r.id.trim() : `brs_${i + 1}`;
    entries.push({ id, title, points: roundPoints(points), maxPoints, date, note });
  }
  return { enabled, maxTotal, thresholds, entries };
}

export function brsMilestones(thresholds: BrsThresholds): BrsMilestone[] {
  const list: BrsMilestone[] = [];
  if (thresholds.credit != null && thresholds.credit > 0) {
    list.push({ key: "credit", label: "Зачёт / допуск", short: "Зачёт", min: thresholds.credit });
  }
  if (thresholds.grade3 != null && thresholds.grade3 > 0) {
    list.push({ key: "grade3", label: "Оценка «3»", short: "3", min: thresholds.grade3 });
  }
  if (thresholds.grade4 != null && thresholds.grade4 > 0) {
    list.push({ key: "grade4", label: "Оценка «4»", short: "4", min: thresholds.grade4 });
  }
  if (thresholds.grade5 != null && thresholds.grade5 > 0) {
    list.push({ key: "grade5", label: "Оценка «5»", short: "5", min: thresholds.grade5 });
  }
  return list.sort((a, b) => a.min - b.min);
}

export function brsSummary(brs: BrsData): BrsSummary {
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
  const nextMilestone = next
    ? { label: next.label, short: next.short, min: next.min, remaining: roundPoints(next.min - total) }
    : null;

  return {
    total,
    maxTotal,
    percent,
    currentLabel,
    currentGrade,
    passed,
    nextMilestone,
    milestones,
  };
}
