import { notFound } from "next/navigation";
import { format } from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { parseSectionsJson } from "@/lib/pdf-outline";
import { LectureView } from "@/components/lectures/lecture-view";

// Распознавание фото тетради (ИИ со зрением) может занять до минуты
export const maxDuration = 120;

export default async function LecturePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const lecture = await prisma.lecture.findFirst({
    where: { id, userId: user.id },
    select: {
      id: true,
      number: true,
      sortOrder: true,
      title: true,
      date: true,
      status: true,
      sections: true,
      summary: true,
      transcript: true,
      subject: { select: { id: true, name: true, emoji: true, color: true, selfStudy: true, examDate: true } },
      attachments: { orderBy: { createdAt: "asc" }, select: { id: true, originalName: true, mimeType: true, size: true } },
      interactives: { orderBy: { createdAt: "asc" }, select: { id: true, title: true, description: true, updatedAt: true } },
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
          attachments: { select: { id: true, mimeType: true, originalName: true } },
        },
      },
    },
  });
  if (!lecture) notFound();

  const ordered = await prisma.lecture.findMany({
    where: { subjectId: lecture.subject.id, userId: user.id },
    orderBy: [{ sortOrder: "asc" }, { number: "asc" }, { createdAt: "asc" }],
    select: { id: true, number: true, title: true },
  });
  const idx = ordered.findIndex((item) => item.id === lecture.id);
  const prev = idx > 0 ? ordered[idx - 1] : null;
  const next = idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : null;

  return (
    <LectureView
      lecture={JSON.parse(
        JSON.stringify({
          ...lecture,
          sections: parseSectionsJson(lecture.sections),
          date: lecture.date ? format(lecture.date, "yyyy-MM-dd") : "",
          subject: {
            ...lecture.subject,
            examDate: lecture.subject.examDate ? lecture.subject.examDate.toISOString() : null,
          },
        }),
      )}
      prev={prev}
      next={next}
    />
  );
}
