/** Закрытие предмета к сессии: автомат, зачёт, сдан экзамен/дифзачёт */

export const SESSION_RESULTS = [
  { value: "AUTO", label: "Автомат", short: "Автомат", withGrade: true },
  { value: "CREDIT", label: "Зачёт", short: "Зачёт", withGrade: false },
  { value: "PASSED", label: "Сдано", short: "Сдано", withGrade: true },
] as const;

export type SessionResult = (typeof SESSION_RESULTS)[number]["value"];

export function isSessionResult(v: unknown): v is SessionResult {
  return v === "AUTO" || v === "CREDIT" || v === "PASSED";
}

export function isSubjectClosed(s: { sessionResult?: string | null }): boolean {
  return isSessionResult(s.sessionResult);
}

/** Короткая подпись для бейджа: «Автомат · 5», «Зачёт», «Сдано · 4» */
export function sessionBadgeText(result: string | null | undefined, grade?: number | null): string | null {
  if (!isSessionResult(result)) return null;
  const meta = SESSION_RESULTS.find((r) => r.value === result)!;
  if (grade && grade >= 2 && grade <= 5) return `${meta.short} · ${grade}`;
  return meta.short;
}
