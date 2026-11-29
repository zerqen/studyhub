import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { parseSectionsJson } from "@/lib/pdf-outline";
import { TrackView } from "@/components/learn/track-view";

export default async function TrackPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  const [track, subjects] = await Promise.all([
    prisma.subject.findFirst({
      where: { id, userId: user.id },
      select: {
        id: true,
        name: true,
        emoji: true,
        color: true,
        description: true,
        archived: true,
        selfStudy: true,
        examDate: true,
        type: true,
        linkedSubjectId: true,
        linkedSubject: { select: { id: true, name: true, emoji: true } },
        attachments: {
          where: {
            lectureId: null,
            OR: [{ mimeType: "application/pdf" }, { originalName: { endsWith: ".pdf", mode: "insensitive" } }],
          },
          orderBy: { originalName: "asc" },
          select: { id: true, originalName: true, size: true },
        },
        lectures: {
          orderBy: [{ sortOrder: "asc" }, { number: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            number: true,
            sortOrder: true,
            title: true,
            status: true,
            sections: true,
            summary: true,
            studiedAt: true,
            updatedAt: true,
            _count: { select: { questions: true, interactives: true, attachments: true } },
            attachments: { select: { mimeType: true, originalName: true } },
            questions: { select: { status: true } },
          },
        },
        interactives: {
          orderBy: { updatedAt: "desc" },
          select: { id: true, title: true, description: true, updatedAt: true, lecture: { select: { title: true, number: true } } },
        },
        questions: {
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            text: true,
            answer: true,
            explanation: true,
            status: true,
            difficulty: true,
            srsDue: true,
            srsInterval: true,
            srsEase: true,
            srsReps: true,
            srsLapses: true,
            lecture: { select: { title: true, number: true } },
            attachments: { select: { id: true, mimeType: true, originalName: true } },
          },
        },
      },
    }),
    prisma.subject.findMany({
      where: { userId: user.id, selfStudy: false, archived: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true, emoji: true },
    }),
  ]);

  if (!track) notFound();

  const topics = track.lectures.map((l) => {
    const pdfs = l.attachments.filter((a) => a.mimeType.includes("pdf") || a.originalName.toLowerCase().endsWith(".pdf")).length;
    return {
      id: l.id,
      number: l.number,
      sortOrder: l.sortOrder,
      title: l.title,
      status: l.status,
      sections: parseSectionsJson(l.sections),
      words: l.summary.trim() ? l.summary.trim().split(/\s+/).length : 0,
      questionsTotal: l._count.questions,
      questionsLearned: l.questions.filter((q) => q.status === "LEARNED").length,
      interactives: l._count.interactives,
      files: l._count.attachments,
      pdfs,
      studiedAt: l.studiedAt ? l.studiedAt.toISOString() : null,
      updatedAt: l.updatedAt.toISOString(),
    };
  });

  return (
    <TrackView
      track={{
        id: track.id,
        name: track.name,
        emoji: track.emoji,
        color: track.color,
        description: track.description,
        archived: track.archived,
        selfStudy: track.selfStudy,
        examDate: track.examDate ? track.examDate.toISOString() : null,
        linkedSubjectId: track.linkedSubjectId,
        linkedSubject: track.linkedSubject,
      }}
      topics={topics}
      unlinkedPdfs={track.attachments}
      interactives={track.interactives.map((i) => ({ ...i, updatedAt: i.updatedAt.toISOString() }))}
      questions={JSON.parse(JSON.stringify(track.questions))}
      subjects={subjects}
    />
  );
}
