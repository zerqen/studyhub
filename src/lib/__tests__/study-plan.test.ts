import { describe, expect, it } from "vitest";
import { courseProgress, pickNextTopic, topicPaceText, topicProgress, type PlanCourse } from "../study-plan";

describe("topicProgress & courseProgress", () => {
  it("считает прогресс темы по разделам и статусу", () => {
    expect(topicProgress({ status: "LEARNED", sections: [] })).toBe(100);
    expect(
      topicProgress({
        status: "IN_PROGRESS",
        sections: [
          { id: "1", title: "§ 1", done: true },
          { id: "2", title: "§ 2", done: false },
        ],
      }),
    ).toBe(50);
    expect(topicProgress({ status: "NOT_STARTED", sections: [] })).toBe(0);
  });

  it("агрегирует прогресс по всему курсу", () => {
    const res = courseProgress([
      {
        id: "t1",
        number: 1,
        sortOrder: 1,
        title: "Тема 1",
        status: "LEARNED",
        sections: [{ id: "1", title: "§ 1", done: true }],
      },
      {
        id: "t2",
        number: 2,
        sortOrder: 2,
        title: "Тема 2",
        status: "IN_PROGRESS",
        sections: [
          { id: "2", title: "§ 1", done: true },
          { id: "3", title: "§ 2", done: false },
        ],
      },
    ]);
    expect(res).toEqual({
      total: 2,
      learned: 1,
      inProgress: 1,
      review: 0,
      notStarted: 0,
      percent: 75,
      sectionsDone: 2,
      sectionsTotal: 3,
    });
  });
});

describe("topicPaceText & pickNextTopic", () => {
  it("подбирает комфортный темп до экзамена", () => {
    expect(topicPaceText(0, 20)).toContain("пройдены");
    expect(topicPaceText(5, 37)).toContain("каждые 6 дн.");
    expect(topicPaceText(10, 12)).toContain("2 темы в день");
  });

  it("выбирает сначала начатую тему, затем требующую повторения, затем самую срочную новую", () => {
    const now = new Date("2026-11-29T12:00:00Z");
    const courses: PlanCourse[] = [
      {
        id: "c1",
        name: "Матан",
        emoji: "📐",
        color: "#2D5BD2",
        examDate: "2027-01-25T00:00:00Z",
        topics: [
          { id: "m1", number: 1, sortOrder: 1, title: "Пределы", status: "NOT_STARTED", sections: [] },
        ],
      },
      {
        id: "c2",
        name: "Линал",
        emoji: "📘",
        color: "#0369A1",
        examDate: "2027-01-12T00:00:00Z",
        topics: [
          { id: "l1", number: 1, sortOrder: 1, title: "Матрицы", status: "NOT_STARTED", sections: [] },
        ],
      },
    ];

    expect(pickNextTopic(courses, now)?.topic.id).toBe("l1");

    courses[0].topics[0].status = "REVIEW";
    expect(pickNextTopic(courses, now)?.topic.id).toBe("m1");

    courses[1].topics[0].status = "IN_PROGRESS";
    expect(pickNextTopic(courses, now)?.topic.id).toBe("l1");
    expect(pickNextTopic(courses, now)?.reason).toBe("Продолжи начатое");
  });
});
