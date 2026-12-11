import { describe, expect, it } from "vitest";
import { brsSummary, defaultBrs, formatPoints, isPhysicsSubject, parseBrs } from "../brs";
import { isSubjectClosed, sessionBadgeText } from "../session-status";

describe("brs", () => {
  it("detects physics subject names", () => {
    expect(isPhysicsSubject("Физика")).toBe(true);
    expect(isPhysicsSubject("Общая физика (механика)")).toBe(true);
    expect(isPhysicsSubject("Математический анализ")).toBe(false);
  });

  it("computes total, grade and next threshold", () => {
    const brs = {
      ...defaultBrs(),
      entries: [
        { id: "1", title: "Лаба 1", points: 12.5, maxPoints: 15 },
        { id: "2", title: "КР 1", points: 50, maxPoints: 60 },
      ],
    };
    const s = brsSummary(brs);
    expect(s.total).toBe(62.5);
    expect(s.currentGrade).toBe(3);
    expect(s.passed).toBe(true);
    expect(s.nextMilestone).toEqual({ label: "Оценка «4»", short: "4", min: 75, remaining: 12.5 });
  });

  it("handles below threshold and top grade", () => {
    const low = brsSummary({ ...defaultBrs(), entries: [{ id: "1", title: "Тест", points: 40 }] });
    expect(low.currentGrade).toBe(2);
    expect(low.passed).toBe(false);
    expect(low.nextMilestone?.remaining).toBe(20);

    const top = brsSummary({ ...defaultBrs(), entries: [{ id: "1", title: "Итог", points: 92 }] });
    expect(top.currentGrade).toBe(5);
    expect(top.nextMilestone).toBeNull();
  });

  it("parses valid JSON and formats decimal points cleanly", () => {
    const parsed = parseBrs({
      enabled: true,
      maxTotal: 100,
      thresholds: { grade3: 55, grade4: 70, grade5: 85 },
      entries: [{ id: "a", title: "Лаба", points: 8.5, maxPoints: 10, date: "2026-12-09" }],
    });
    expect(parsed?.entries).toHaveLength(1);
    expect(formatPoints(8.5)).toBe("8.5");
    expect(formatPoints(10.0)).toBe("10");
  });
});

describe("session-status", () => {
  it("formats badges and detects closed subjects", () => {
    expect(sessionBadgeText("AUTO", 5)).toBe("Автомат · 5");
    expect(sessionBadgeText("AUTO", null)).toBe("Автомат");
    expect(sessionBadgeText("CREDIT", null)).toBe("Зачёт");
    expect(sessionBadgeText("PASSED", 4)).toBe("Сдано · 4");
    expect(sessionBadgeText(null, 5)).toBeNull();
    expect(isSubjectClosed({ sessionResult: "AUTO" })).toBe(true);
    expect(isSubjectClosed({ sessionResult: null })).toBe(false);
  });
});
