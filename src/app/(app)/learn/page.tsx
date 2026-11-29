import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { isDue } from "@/lib/srs";
import { parseSectionsJson } from "@/lib/pdf-outline";
import { courseProgress, pickNextTopic, type PlanCourse } from "@/lib/study-plan";
import { LearnHome, type LearnCourseCard } from "@/components/learn/learn-home";

export const metadata = { title: "Изучаю" };

export default async function LearnPage({ searchParams }: { searchParams: Promise<{ archived?: string }> }) {
  const user = await requireUser();
  const archived = (await searchParams).archived === "1";
  const now = new Date();

  const [allSubjects, recentLectures, questionStats, unlinkedPdfCounts, archivedTracksCount] = await Promise.all([
    prisma.subject.findMany({
      where: { userId: user.id, archived },
      orderBy: [{ examDate: { sort: "asc", nulls: "last" } }, { updatedAt: "desc" }],
      select: {
        id: true,
        name: true,
        emoji: true,
        color: true,
        description: true,
        selfStudy: true,
        examDate: true,
        type: true,
        updatedAt: true,
        linkedSubject: { select: { id: true, name: true, emoji: true } },
        _count: { select: { interactives: true } },
        lectures: {
          orderBy: [{ sortOrder: "asc" }, { number: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            number: true,
            sortOrder: true,
            title: true,
            status: true,
            sections: true,
            studiedAt: true,
            updatedAt: true,
          },
        },
      },
    }),
    archived
      ? Promise.resolve([])
      : prisma.lecture.findMany({
          where: { userId: user.id, subject: { archived: false } },
          orderBy: [{ studiedAt: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }],
          take: 6,
          select: {
            id: true,
            title: true,
            number: true,
            status: true,
            updatedAt: true,
            studiedAt: true,
            subject: { select: { id: true, name: true, emoji: true, color: true } },
          },
        }),
    prisma.question.findMany({
      where: { userId: user.id, subject: { archived: false } },
      select: { subjectId: true, status: true, srsReps: true, srsDue: true },
    }),
    prisma.attachment.groupBy({
      by: ["subjectId"],
      where: {
        userId: user.id,
        lectureId: null,
        subjectId: { not: null },
        OR: [{ mimeType: "application/pdf" }, { originalName: { endsWith: ".pdf", mode: "insensitive" } }],
      },
      _count: { _all: true },
    }),
    prisma.subject.count({ where: { userId: user.id, selfStudy: true, archived: true } }),
  ]);

  const qBySubject = new Map<string, { total: number; learned: number; due: number }>();
  let totalDue = 0;
  for (const q of questionStats) {
    const cur = qBySubject.get(q.subjectId) ?? { total: 0, learned: 0, due: 0 };
    cur.total++;
    if (q.status === "LEARNED") cur.learned++;
    if (q.srsReps > 0 && isDue(q.srsDue, now)) {
      cur.due++;
      totalDue++;
    }
    qBySubject.set(q.subjectId, cur);
  }

  const pdfBySubject = new Map<string, number>();
  for (const row of unlinkedPdfCounts) {
    if (row.subjectId) pdfBySubject.set(row.subjectId, row._count._all);
  }

  const planCourses: PlanCourse[] = allSubjects.map((s) => ({
    id: s.id,
    name: s.name,
    emoji: s.emoji,
    color: s.color,
    selfStudy: s.selfStudy,
    examDate: s.examDate,
    topics: s.lectures.map((l) => ({
      id: l.id,
      number: l.number,
      sortOrder: l.sortOrder,
      title: l.title,
      status: l.status,
      sections: parseSectionsJson(l.sections),
      updatedAt: l.updatedAt,
      studiedAt: l.studiedAt,
    })),
  }));

  const nextPick = archived ? null : pickNextTopic(planCourses, now);

  const cards: LearnCourseCard[] = allSubjects.map((s, idx) => {
    const plan = planCourses[idx];
    const progress = courseProgress(plan.topics);
    const nextTopic = plan.topics.find((t) => t.status === "IN_PROGRESS") ?? plan.topics.find((t) => t.status !== "LEARNED") ?? null;
    const q = qBySubject.get(s.id) ?? { total: 0, learned: 0, due: 0 };
    const latestLectureAt = s.lectures.reduce<Date | null>((acc, l) => (!acc || l.updatedAt > acc ? l.updatedAt : acc), null);
    const lastAt = latestLectureAt && latestLectureAt > s.updatedAt ? latestLectureAt : s.updatedAt;

    return {
      id: s.id,
      name: s.name,
      emoji: s.emoji,
      color: s.color,
      description: s.description,
      selfStudy: s.selfStudy,
      examDate: s.examDate ? s.examDate.toISOString() : null,
      linkedSubject: s.linkedSubject,
      progress,
      nextTopic: nextTopic ? { id: nextTopic.id, number: nextTopic.number, title: nextTopic.title, status: nextTopic.status } : null,
      questionsTotal: q.total,
      questionsLearned: q.learned,
      interactives: s._count.interactives,
      unlinkedPdfs: pdfBySubject.get(s.id) ?? 0,
      lastAt: lastAt.toISOString(),
    };
  });

  const totals = cards.reduce(
    (acc, c) => {
      acc.topics += c.progress.total;
      acc.learned += c.progress.learned;
      acc.sectionsDone += c.progress.sectionsDone;
      acc.sectionsTotal += c.progress.sectionsTotal;
      return acc;
    },
    { topics: 0, learned: 0, sectionsDone: 0, sectionsTotal: 0 },
  );

  const uniSubjects = allSubjects
    .filter((s) => !s.selfStudy)
    .map((s) => ({ id: s.id, name: s.name, emoji: s.emoji }));

  const importerCourses = allSubjects.map((s) => ({ id: s.id, name: s.name, emoji: s.emoji }));

  return (
    <LearnHome
      archived={archived}
      archivedCount={archivedTracksCount}
      courses={cards}
      totals={{ ...totals, dueQuestions: totalDue }}
      nextPick={
        nextPick
          ? {
              courseId: nextPick.course.id,
              courseName: nextPick.course.name,
              courseEmoji: nextPick.course.emoji,
              courseColor: nextPick.course.color,
              topicId: nextPick.topic.id,
              topicNumber: nextPick.topic.number,
              topicTitle: nextPick.topic.title,
              topicStatus: nextPick.topic.status,
              sectionsDone: nextPick.topic.sections.filter((s) => s.done).length,
              sectionsTotal: nextPick.topic.sections.length,
              reason: nextPick.reason,
              pace: nextPick.pace,
              daysLeft: nextPick.daysLeft,
            }
          : null
      }
      recent={recentLectures.map((r) => ({
        id: r.id,
        title: r.title,
        number: r.number,
        status: r.status,
        updatedAt: (r.studiedAt ?? r.updatedAt).toISOString(),
        subject: r.subject,
      }))}
      subjects={uniSubjects}
      importerCourses={importerCourses}
    />
  );
}
