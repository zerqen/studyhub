"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { lectureSchema, topicSectionSchema } from "@/lib/validations";
import { refreshAll, withUser, type ActionResult } from "@/lib/action";
import { removeUpload, readStored } from "@/lib/files";
import type { LectureStatus } from "@/lib/constants";
import { extractPdfFromBytes } from "@/lib/pdf";
import { createSectionsFromTitles, mergeSections, parseSectionsJson, type TopicSection } from "@/lib/pdf-outline";

const lectureStatusSchema = z.enum(["NOT_STARTED", "IN_PROGRESS", "REVIEW", "LEARNED"]);

function normalizeTitle(title: string) {
  return title.toLowerCase().replace(/[^a-zа-яё0-9]+/giu, " ").trim();
}

export async function createLecture(input: unknown): Promise<ActionResult<{ id: string }>> {
  return withUser(async (userId) => {
    const parsed = lectureSchema.safeParse(input);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Некорректные данные");
    const subject = await prisma.subject.findFirst({ where: { id: parsed.data.subjectId, userId }, select: { id: true } });
    if (!subject) throw new Error("Предмет не найден");
    // Номер по умолчанию — следующий по порядку
    let number = parsed.data.number ?? null;
    const agg = await prisma.lecture.aggregate({ where: { subjectId: subject.id }, _max: { number: true, sortOrder: true } });
    if (number === null) {
      number = (agg._max.number ?? 0) + 1;
    }
    const sortOrder = parsed.data.sortOrder ?? Math.max((agg._max.sortOrder ?? 0) + 1, number);
    const lecture = await prisma.lecture.create({
      data: {
        userId,
        subjectId: subject.id,
        title: parsed.data.title,
        number,
        date: parsed.data.date ?? null,
        summary: parsed.data.summary ?? "",
        status: parsed.data.status ?? "NOT_STARTED",
        sections: parsed.data.sections ?? [],
        sortOrder,
      },
    });
    refreshAll();
    return { id: lecture.id };
  });
}

export async function updateLecture(id: string, input: unknown): Promise<ActionResult> {
  return withUser(async (userId) => {
    const parsed = lectureSchema.partial().safeParse(input);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Некорректные данные");
    const existing = await prisma.lecture.findFirst({ where: { id, userId }, select: { id: true } });
    if (!existing) throw new Error("Лекция не найдена");
    const { subjectId: _ignored, ...data } = parsed.data;
    void _ignored;
    await prisma.lecture.update({ where: { id }, data });
    refreshAll();
  });
}

/** Автосохранение конспекта без перерисовки страницы */
export async function saveLectureSummary(id: string, summary: string): Promise<ActionResult> {
  return withUser(async (userId) => {
    const res = await prisma.lecture.updateMany({ where: { id, userId }, data: { summary: summary.slice(0, 100_000) } });
    if (!res.count) throw new Error("Лекция не найдена");
  });
}

/** Смена статуса изучения темы */
export async function setLectureStatus(id: string, status: LectureStatus): Promise<ActionResult<{ status: LectureStatus }>> {
  return withUser(async (userId) => {
    const parsed = lectureStatusSchema.safeParse(status);
    if (!parsed.success) throw new Error("Некорректный статус");
    const nextStatus = parsed.data;
    const existing = await prisma.lecture.findFirst({
      where: { id, userId },
      select: { id: true, title: true, subjectId: true, status: true },
    });
    if (!existing) throw new Error("Тема не найдена");

    await prisma.lecture.update({
      where: { id },
      data: {
        status: nextStatus,
        studiedAt: nextStatus === "NOT_STARTED" ? null : new Date(),
      },
    });

    if (nextStatus === "LEARNED" && existing.status !== "LEARNED") {
      await prisma.progressLog.create({
        data: {
          userId,
          subjectId: existing.subjectId,
          type: "lecture_learned",
          value: existing.title.slice(0, 120),
        },
      });
    }

    refreshAll();
    return { status: nextStatus };
  });
}

/** Сохраняет чеклист разделов темы и автоматически подстраивает её статус */
export async function updateLectureSections(
  id: string,
  sections: TopicSection[],
): Promise<ActionResult<{ status: LectureStatus; sections: TopicSection[] }>> {
  return withUser(async (userId) => {
    const parsed = z.array(topicSectionSchema).max(100).safeParse(sections);
    if (!parsed.success) throw new Error("Некорректный список разделов");

    const existing = await prisma.lecture.findFirst({
      where: { id, userId },
      select: { id: true, title: true, subjectId: true, status: true },
    });
    if (!existing) throw new Error("Тема не найдена");

    const list = parsed.data;
    const allDone = list.length > 0 && list.every((s) => s.done);
    const anyDone = list.some((s) => s.done);

    let nextStatus = (existing.status || "NOT_STARTED") as LectureStatus;
    if (allDone && existing.status !== "REVIEW") nextStatus = "LEARNED";
    else if (existing.status === "LEARNED" && !allDone) nextStatus = "IN_PROGRESS";
    else if (existing.status === "NOT_STARTED" && anyDone) nextStatus = "IN_PROGRESS";

    await prisma.lecture.update({
      where: { id },
      data: {
        sections: list,
        status: nextStatus,
        studiedAt: nextStatus === "NOT_STARTED" && !anyDone ? null : new Date(),
      },
    });

    if (nextStatus === "LEARNED" && existing.status !== "LEARNED") {
      await prisma.progressLog.create({
        data: {
          userId,
          subjectId: existing.subjectId,
          type: "lecture_learned",
          value: existing.title.slice(0, 120),
        },
      });
    }

    refreshAll();
    return { status: nextStatus, sections: list };
  });
}

/** Перестановка порядка тем внутри предмета или направления */
export async function reorderLectures(subjectId: string, orderedIds: string[]): Promise<ActionResult> {
  return withUser(async (userId) => {
    const subject = await prisma.subject.findFirst({ where: { id: subjectId, userId }, select: { id: true } });
    if (!subject) throw new Error("Курс не найден");

    const all = await prisma.lecture.findMany({
      where: { subjectId, userId },
      orderBy: [{ sortOrder: "asc" }, { number: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    const valid = new Set(all.map((l) => l.id));
    const head = orderedIds.filter((id) => valid.has(id));
    const seen = new Set(head);
    const tail = all.map((l) => l.id).filter((id) => !seen.has(id));
    const finalOrder = [...head, ...tail];

    await prisma.$transaction(
      finalOrder.map((id, idx) =>
        prisma.lecture.updateMany({
          where: { id, userId, subjectId },
          data: { sortOrder: idx + 1 },
        }),
      ),
    );
    refreshAll();
  });
}

async function readLecturePdf(userId: string, lectureId: string, attachmentId?: string) {
  const att = await prisma.attachment.findFirst({
    where: {
      userId,
      lectureId,
      ...(attachmentId ? { id: attachmentId } : {}),
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, originalName: true, mimeType: true, storagePath: true },
  });
  if (!att || (!att.mimeType.includes("pdf") && !att.originalName.toLowerCase().endsWith(".pdf"))) {
    throw new Error("PDF не найден в этой теме");
  }
  const bytes = await readStored(att.storagePath);
  const parsed = await extractPdfFromBytes(bytes, att.originalName);
  return { att, parsed };
}

/** Извлекает разделы § из прикреплённого PDF темы, сохраняя отмеченные пункты */
export async function extractLecturePdfOutline(
  lectureId: string,
  attachmentId?: string,
): Promise<ActionResult<{ sections: TopicSection[]; pageCount: number }>> {
  return withUser(async (userId) => {
    const lecture = await prisma.lecture.findFirst({
      where: { id: lectureId, userId },
      select: { id: true, sections: true },
    });
    if (!lecture) throw new Error("Тема не найдена");

    const { parsed } = await readLecturePdf(userId, lectureId, attachmentId);
    if (!parsed.sections.length) {
      throw new Error("В этом PDF не удалось выделить оглавление или параграфы §");
    }

    const merged = mergeSections(parseSectionsJson(lecture.sections), parsed.sections);
    await prisma.lecture.update({ where: { id: lectureId }, data: { sections: merged } });
    refreshAll();
    return { sections: merged, pageCount: parsed.pageCount };
  });
}

/** Извлекает чистый текст PDF темы для генерации вопросов через ИИ */
export async function extractLecturePdfText(
  lectureId: string,
  attachmentId?: string,
): Promise<ActionResult<{ text: string; pageCount: number; filename: string }>> {
  return withUser(async (userId) => {
    const { att, parsed } = await readLecturePdf(userId, lectureId, attachmentId);
    if (!parsed.plainText || parsed.plainText.length < 40) {
      throw new Error("В PDF почти нет текстового слоя — попробуй загрузить страницы как фото для OCR");
    }
    return { text: parsed.plainText, pageCount: parsed.pageCount, filename: att.originalName };
  });
}

async function upsertTopicFromPdf(
  userId: string,
  subjectId: string,
  att: { id: string; originalName: string; storagePath: string },
  opts: { mode?: "auto" | "new"; targetLectureId?: string } = {},
) {
  const bytes = await readStored(att.storagePath);
  const parsed = await extractPdfFromBytes(bytes, att.originalName);
  const mode = opts.mode ?? "auto";

  if (opts.targetLectureId) {
    const target = await prisma.lecture.findFirst({
      where: { id: opts.targetLectureId, userId, subjectId },
      select: { id: true, title: true, sections: true },
    });
    if (!target) throw new Error("Целевая тема не найдена");
    const nextSections = parsed.sections.length
      ? mergeSections(parseSectionsJson(target.sections), parsed.sections)
      : parseSectionsJson(target.sections);
    await prisma.$transaction([
      prisma.lecture.update({ where: { id: target.id }, data: { sections: nextSections } }),
      prisma.attachment.update({ where: { id: att.id }, data: { lectureId: target.id, subjectId } }),
    ]);
    return { lectureId: target.id, title: target.title, sectionsCount: nextSections.length, action: "updated" as const };
  }

  const existingLectures = await prisma.lecture.findMany({
    where: { subjectId, userId },
    orderBy: [{ sortOrder: "asc" }, { number: "asc" }, { createdAt: "asc" }],
    select: { id: true, number: true, sortOrder: true, title: true, sections: true },
  });

  const matched =
    mode === "auto"
      ? existingLectures.find(
          (l) =>
            (parsed.number !== null && l.number === parsed.number) ||
            normalizeTitle(l.title) === normalizeTitle(parsed.title),
        )
      : undefined;

  if (matched) {
    const nextSections = parsed.sections.length
      ? mergeSections(parseSectionsJson(matched.sections), parsed.sections)
      : parseSectionsJson(matched.sections);
    await prisma.$transaction([
      prisma.lecture.update({
        where: { id: matched.id },
        data: { title: parsed.title, sections: nextSections },
      }),
      prisma.attachment.update({ where: { id: att.id }, data: { lectureId: matched.id, subjectId } }),
    ]);
    return { lectureId: matched.id, title: parsed.title, sectionsCount: nextSections.length, action: "updated" as const };
  }

  const maxNum = existingLectures.reduce((m, l) => Math.max(m, l.number ?? 0), 0);
  const maxSort = existingLectures.reduce((m, l) => Math.max(m, l.sortOrder ?? 0), 0);
  const number = parsed.number ?? maxNum + 1;
  const sortOrder = parsed.number ?? maxSort + 1;
  const nextSections = createSectionsFromTitles(parsed.sections);

  const created = await prisma.lecture.create({
    data: {
      userId,
      subjectId,
      number,
      sortOrder,
      title: parsed.title,
      status: "NOT_STARTED",
      sections: nextSections,
    },
    select: { id: true, title: true },
  });
  await prisma.attachment.update({ where: { id: att.id }, data: { lectureId: created.id, subjectId } });
  return { lectureId: created.id, title: created.title, sectionsCount: nextSections.length, action: "created" as const };
}

/** Превращает уже загруженные в предмет PDF-файлы (без привязки к лекции) в темы с разделами */
export async function convertSubjectPdfsToTopics(
  subjectId: string,
  attachmentIds: string[],
): Promise<ActionResult<{ created: number; updated: number }>> {
  return withUser(async (userId) => {
    const subject = await prisma.subject.findFirst({ where: { id: subjectId, userId }, select: { id: true } });
    if (!subject) throw new Error("Курс не найден");

    const files = await prisma.attachment.findMany({
      where: {
        id: { in: attachmentIds },
        userId,
        subjectId,
        lectureId: null,
      },
      orderBy: { originalName: "asc" },
      select: { id: true, originalName: true, mimeType: true, storagePath: true },
    });

    const pdfs = files.filter((f) => f.mimeType.includes("pdf") || f.originalName.toLowerCase().endsWith(".pdf"));
    if (!pdfs.length) throw new Error("Подходящие PDF-файлы не выбраны");

    let created = 0;
    let updated = 0;
    for (const pdf of pdfs) {
      const res = await upsertTopicFromPdf(userId, subjectId, pdf, { mode: "auto" });
      if (res.action === "created") created++;
      else updated++;
    }

    refreshAll();
    return { created, updated };
  });
}

/** После загрузки PDF в браузере создаёт новую тему или обновляет совпавшую с сохранением прогресса */
export async function syncUploadedPdfTopic(input: {
  subjectId: string;
  attachmentId: string;
  mode: "auto" | "new";
  targetLectureId?: string;
}): Promise<ActionResult<{ lectureId: string; title: string; sectionsCount: number; action: "created" | "updated" }>> {
  return withUser(async (userId) => {
    const subject = await prisma.subject.findFirst({ where: { id: input.subjectId, userId }, select: { id: true } });
    if (!subject) throw new Error("Курс не найден");

    const att = await prisma.attachment.findFirst({
      where: { id: input.attachmentId, userId },
      select: { id: true, originalName: true, mimeType: true, storagePath: true },
    });
    if (!att) throw new Error("Загруженный файл не найден");
    if (!att.mimeType.includes("pdf") && !att.originalName.toLowerCase().endsWith(".pdf")) {
      throw new Error("Файл не является PDF");
    }

    const res = await upsertTopicFromPdf(userId, subject.id, att, {
      mode: input.mode,
      targetLectureId: input.targetLectureId,
    });
    refreshAll();
    return res;
  });
}

export async function deleteLecture(id: string): Promise<ActionResult<{ subjectId: string }>> {
  return withUser(async (userId) => {
    const lecture = await prisma.lecture.findFirst({
      where: { id, userId },
      select: { subjectId: true, attachments: { select: { storagePath: true } } },
    });
    if (!lecture) throw new Error("Лекция не найдена");
    // Вопросы лекции остаются в предмете (lectureId → null), файлы удаляются вместе с лекцией
    await prisma.lecture.delete({ where: { id } });
    await Promise.allSettled(lecture.attachments.map((a) => removeUpload(a.storagePath)));
    refreshAll();
    return { subjectId: lecture.subjectId };
  });
}
