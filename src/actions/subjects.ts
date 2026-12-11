"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { subjectSchema } from "@/lib/validations";
import { refreshAll, withUser, type ActionResult } from "@/lib/action";
import { roundPoints, type BrsData } from "@/lib/brs";

const sessionSchema = z.object({
  sessionResult: z.enum(["AUTO", "CREDIT", "PASSED"]).nullable(),
  sessionGrade: z.number().int().min(2).max(5).nullable().optional(),
  sessionNote: z.string().trim().max(240).nullable().optional(),
});

const brsOptNum = z.number().min(0).max(10000).nullable().optional();
const brsSchema = z.object({
  enabled: z.boolean(),
  maxTotal: z.number().min(1).max(10000),
  thresholds: z.object({
    credit: brsOptNum,
    grade3: brsOptNum,
    grade4: brsOptNum,
    grade5: brsOptNum,
  }),
  entries: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(64),
        title: z.string().trim().min(1, "Укажи название работы").max(120),
        points: z.number().min(-1000).max(10000),
        maxPoints: brsOptNum,
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
        note: z.string().trim().max(300).nullable().optional(),
      }),
    )
    .max(200),
});

export async function createSubject(input: unknown): Promise<ActionResult<{ id: string }>> {
  return withUser(async (userId) => {
    const parsed = subjectSchema.safeParse(input);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Некорректные данные");
    const subject = await prisma.subject.create({ data: { ...parsed.data, userId } });
    refreshAll();
    return { id: subject.id };
  });
}

export async function updateSubject(id: string, input: unknown): Promise<ActionResult> {
  return withUser(async (userId) => {
    const parsed = subjectSchema.partial().safeParse(input);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Некорректные данные");
    const res = await prisma.subject.updateMany({ where: { id, userId }, data: parsed.data });
    if (!res.count) throw new Error("Предмет не найден");
    refreshAll();
  });
}

export async function deleteSubject(id: string): Promise<ActionResult> {
  return withUser(async (userId) => {
    const res = await prisma.subject.deleteMany({ where: { id, userId } });
    if (!res.count) throw new Error("Предмет не найден");
    refreshAll();
  });
}

export async function archiveSubject(id: string, archived: boolean): Promise<ActionResult> {
  return withUser(async (userId) => {
    const res = await prisma.subject.updateMany({ where: { id, userId }, data: { archived } });
    if (!res.count) throw new Error("Предмет не найден");
    refreshAll();
  });
}

/** Отметить предмет закрытым к сессии (автомат, зачёт, сдан) или снять отметку */
export async function setSubjectSession(id: string, input: unknown): Promise<ActionResult> {
  return withUser(async (userId) => {
    const parsed = sessionSchema.safeParse(input);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Некорректные данные");
    const existing = await prisma.subject.findFirst({ where: { id, userId }, select: { id: true, sessionResult: true } });
    if (!existing) throw new Error("Предмет не найден");
    const { sessionResult, sessionGrade, sessionNote } = parsed.data;
    const grade = sessionResult && sessionResult !== "CREDIT" ? (sessionGrade ?? null) : null;
    await prisma.subject.update({
      where: { id },
      data: {
        sessionResult,
        sessionGrade: grade,
        sessionNote: sessionResult ? sessionNote || null : null,
        closedAt: sessionResult ? new Date() : null,
      },
    });
    if (sessionResult && !existing.sessionResult) {
      await prisma.progressLog.create({
        data: { userId, subjectId: id, type: "SUBJECT_CLOSED", value: grade ? `${sessionResult}:${grade}` : sessionResult },
      });
    }
    refreshAll();
  });
}

/** Сохранить настройки и баллы БРС предмета */
export async function saveSubjectBrs(id: string, input: unknown): Promise<ActionResult<BrsData>> {
  return withUser(async (userId) => {
    const parsed = brsSchema.safeParse(input);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Некорректные данные БРС");
    const data: BrsData = {
      enabled: parsed.data.enabled,
      maxTotal: roundPoints(parsed.data.maxTotal),
      thresholds: {
        credit: parsed.data.thresholds.credit != null ? roundPoints(parsed.data.thresholds.credit) : null,
        grade3: parsed.data.thresholds.grade3 != null ? roundPoints(parsed.data.thresholds.grade3) : null,
        grade4: parsed.data.thresholds.grade4 != null ? roundPoints(parsed.data.thresholds.grade4) : null,
        grade5: parsed.data.thresholds.grade5 != null ? roundPoints(parsed.data.thresholds.grade5) : null,
      },
      entries: parsed.data.entries.map((e) => ({
        id: e.id,
        title: e.title,
        points: roundPoints(e.points),
        maxPoints: e.maxPoints != null ? roundPoints(e.maxPoints) : null,
        date: e.date || null,
        note: e.note || null,
      })),
    };
    const res = await prisma.subject.updateMany({ where: { id, userId }, data: { brs: data } });
    if (!res.count) throw new Error("Предмет не найден");
    refreshAll();
    return data;
  });
}
