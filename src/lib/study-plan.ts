import type { LectureStatus } from "./constants";
import type { TopicSection } from "./pdf-outline";
import { plural } from "./subject-view";

export type PlanTopic = {
  id: string;
  number: number | null;
  sortOrder: number;
  title: string;
  status: string;
  sections: TopicSection[];
  updatedAt?: string | Date;
  studiedAt?: string | Date | null;
  questionsTotal?: number;
  questionsLearned?: number;
};

export type PlanCourse = {
  id: string;
  name: string;
  emoji: string;
  color: string;
  selfStudy?: boolean;
  examDate?: string | Date | null;
  topics: PlanTopic[];
};

/** Прогресс изучения одной темы (0..100) с учётом статуса, разделов § и вопросов */
export function topicProgress(topic: {
  status: string;
  sections: TopicSection[];
  questionsTotal?: number;
  questionsLearned?: number;
}): number {
  if (topic.status === "LEARNED") return 100;

  if (topic.sections.length > 0) {
    const done = topic.sections.filter((s) => s.done).length;
    if (done === topic.sections.length) return 95;
    if (done > 0) return Math.round((done / topic.sections.length) * 100);
    if (topic.status === "IN_PROGRESS") return 15;
    if (topic.status === "REVIEW") return 50;
    return 0;
  }

  if (topic.questionsTotal && topic.questionsTotal > 0) {
    const qShare = Math.round(((topic.questionsLearned ?? 0) / topic.questionsTotal) * 100);
    if (qShare > 0) return qShare;
  }

  if (topic.status === "IN_PROGRESS") return 30;
  if (topic.status === "REVIEW") return 60;
  return 0;
}

/** Сводный прогресс по всем темам курса/предмета */
export function courseProgress(topics: PlanTopic[]) {
  let learned = 0;
  let inProgress = 0;
  let review = 0;
  let notStarted = 0;
  let sectionsDone = 0;
  let sectionsTotal = 0;
  let sumPercent = 0;

  for (const t of topics) {
    const status = (t.status || "NOT_STARTED") as LectureStatus;
    if (status === "LEARNED") learned++;
    else if (status === "IN_PROGRESS") inProgress++;
    else if (status === "REVIEW") review++;
    else notStarted++;

    sectionsTotal += t.sections.length;
    sectionsDone += t.sections.filter((s) => s.done).length;
    sumPercent += topicProgress(t);
  }

  const total = topics.length;
  const percent = total ? Math.round(sumPercent / total) : 0;
  return { total, learned, inProgress, review, notStarted, percent, sectionsDone, sectionsTotal };
}

/** Комфортный темп до экзамена: стараемся закрыть все темы за 7 дней до экзамена */
export function topicPaceText(remainingTopics: number, daysLeft: number | null): string | null {
  if (remainingTopics <= 0) return "все темы пройдены — время повторять";
  if (daysLeft === null || daysLeft < 0) return null;

  const prepDays = Math.max(1, daysLeft - 7);
  if (remainingTopics >= prepDays) {
    const perDay = Math.ceil(remainingTopics / prepDays);
    return `≈ ${perDay} ${plural(perDay, "тема", "темы", "тем")} в день — и успеешь к экзамену`;
  }

  const everyDays = Math.max(1, Math.floor(prepDays / remainingTopics));
  if (everyDays === 1) return "≈ 1 тема в день — и успеешь за неделю до экзамена";
  return `≈ 1 тема каждые ${everyDays} дн. — комфортный темп до сессии`;
}

function daysBetween(target: string | Date | null | undefined, now: Date): number | null {
  if (!target) return null;
  const d = typeof target === "string" ? new Date(target) : target;
  if (Number.isNaN(d.getTime())) return null;
  const ms = 86_400_000;
  const utcNow = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const utcTarget = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return Math.round((utcTarget - utcNow) / ms);
}

function sortTopicsOrder(a: PlanTopic, b: PlanTopic) {
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  const an = a.number ?? Number.MAX_SAFE_INTEGER;
  const bn = b.number ?? Number.MAX_SAFE_INTEGER;
  if (an !== bn) return an - bn;
  return a.title.localeCompare(b.title, "ru");
}

function lastTouchedTime(t: PlanTopic): number {
  const raw = t.studiedAt ?? t.updatedAt;
  if (!raw) return 0;
  const d = typeof raw === "string" ? new Date(raw) : raw;
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

export type NextTopicPick = {
  course: PlanCourse;
  topic: PlanTopic;
  reason: string;
  pace: string | null;
  daysLeft: number | null;
};

/**
 * Выбирает «С чего начать прямо сейчас»:
 * 1) Уже начатая тема (`IN_PROGRESS`) — чтобы довести до конца;
 * 2) Тема, отмеченная к повторению (`REVIEW`);
 * 3) Первая по порядку неначатая тема (`NOT_STARTED`) из самого срочного курса (с учётом даты экзамена и числа тем).
 */
export function pickNextTopic(courses: PlanCourse[], now = new Date()): NextTopicPick | null {
  const withTopics = courses.filter((c) => c.topics.length > 0);
  if (!withTopics.length) return null;

  // 1. В процессе — самая недавно тронутая
  const inProgress: { course: PlanCourse; topic: PlanTopic }[] = [];
  for (const course of withTopics) {
    const ordered = [...course.topics].sort(sortTopicsOrder);
    for (const topic of ordered) {
      if (topic.status === "IN_PROGRESS") inProgress.push({ course, topic });
    }
  }
  if (inProgress.length > 0) {
    inProgress.sort((a, b) => lastTouchedTime(b.topic) - lastTouchedTime(a.topic));
    const pick = inProgress[0];
    const remaining = pick.course.topics.filter((t) => t.status !== "LEARNED").length;
    const daysLeft = daysBetween(pick.course.examDate, now);
    return {
      course: pick.course,
      topic: pick.topic,
      reason: "Продолжи начатое",
      pace: topicPaceText(remaining, daysLeft),
      daysLeft,
    };
  }

  // 2. Нужно повторить
  for (const course of withTopics) {
    const ordered = [...course.topics].sort(sortTopicsOrder);
    const rev = ordered.find((t) => t.status === "REVIEW");
    if (rev) {
      const remaining = course.topics.filter((t) => t.status !== "LEARNED").length;
      const daysLeft = daysBetween(course.examDate, now);
      return {
        course,
        topic: rev,
        reason: "Пора освежить тему",
        pace: topicPaceText(remaining, daysLeft),
        daysLeft,
      };
    }
  }

  // 3. Не начато: приоритет по ближайшему экзамену (меньше дней на 1 оставшуюся тему), затем без даты экзамена
  const freshCandidates = withTopics
    .map((course) => {
      const ordered = [...course.topics].sort(sortTopicsOrder);
      const topic = ordered.find((t) => t.status !== "LEARNED");
      if (!topic) return null;
      const remaining = course.topics.filter((t) => t.status !== "LEARNED").length;
      const daysLeft = daysBetween(course.examDate, now);
      const urgency =
        daysLeft !== null && daysLeft >= 0
          ? daysLeft / Math.max(1, remaining)
          : daysLeft !== null && daysLeft < 0
            ? 90_000 + Math.abs(daysLeft)
            : 100_000 + (course.selfStudy ? 1_000 : 0);
      return { course, topic, remaining, daysLeft, urgency };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.urgency - b.urgency);

  if (freshCandidates.length > 0) {
    const best = freshCandidates[0];
    const reason =
      best.daysLeft !== null && best.daysLeft >= 0
        ? best.daysLeft === 0
          ? "Экзамен сегодня · следующая тема"
          : `До экзамена ${best.daysLeft} ${plural(best.daysLeft, "день", "дня", "дней")} · начни по порядку`
        : "Следующая тема по порядку";
    return {
      course: best.course,
      topic: best.topic,
      reason,
      pace: topicPaceText(best.remaining, best.daysLeft),
      daysLeft: best.daysLeft,
    };
  }

  return null;
}
