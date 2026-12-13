import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { mobileError, mobileJson, requireMobileUser } from "@/lib/mobile-auth";
import { parseBrs, roundPoints } from "@/lib/brs";
import { subjectProgress } from "@/lib/progress";

const brsOptNum = z.number().min(0).max(10000).nullable().optional();

const updateMobileSubjectSchema = z.object({
  sessionResult: z.enum(["AUTO", "CREDIT", "PASSED"]).nullable().optional(),
  sessionGrade: z.number().int().min(2).max(5).nullable().optional(),
  sessionNote: z.string().trim().max(240).nullable().optional(),
  brs: z
    .object({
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
    })
    .nullable()
    .optional(),
});

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await requireMobileUser(req);
  if (!user) return mobileError("Требуется авторизация", 401);

  const { id } = await ctx.params;
  const existing = await prisma.subject.findFirst({
    where: { id, userId: user.id },
    select: { id: true, sessionResult: true },
  });
  if (!existing) return mobileError("Предмет не найден", 404);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return mobileError("Некорректный JSON", 400);
  }

  const parsed = updateMobileSubjectSchema.safeParse(body);
  if (!parsed.success) {
    return mobileError(parsed.error.issues[0]?.message ?? "Некорректные данные", 400);
  }

  const d = parsed.data;
  const data: Record<string, unknown> = {};

  let logClosed: string | null = null;
  if (d.sessionResult !== undefined) {
    const res = d.sessionResult;
    const grade = res && res !== "CREDIT" ? (d.sessionGrade ?? null) : null;
    data.sessionResult = res;
    data.sessionGrade = grade;
    data.sessionNote = res ? d.sessionNote ?? null : null;
    data.closedAt = res ? new Date() : null;
    if (res && !existing.sessionResult) {
      logClosed = grade ? `${res}:${grade}` : res;
    }
  } else {
    if (d.sessionGrade !== undefined) data.sessionGrade = d.sessionGrade;
    if (d.sessionNote !== undefined) data.sessionNote = d.sessionNote;
  }

  if (d.brs !== undefined) {
    data.brs = d.brs
      ? {
          enabled: d.brs.enabled,
          maxTotal: roundPoints(d.brs.maxTotal),
          thresholds: {
            credit: d.brs.thresholds.credit != null ? roundPoints(d.brs.thresholds.credit) : null,
            grade3: d.brs.thresholds.grade3 != null ? roundPoints(d.brs.thresholds.grade3) : null,
            grade4: d.brs.thresholds.grade4 != null ? roundPoints(d.brs.thresholds.grade4) : null,
            grade5: d.brs.thresholds.grade5 != null ? roundPoints(d.brs.thresholds.grade5) : null,
          },
          entries: d.brs.entries.map((e) => ({
            id: e.id,
            title: e.title,
            points: roundPoints(e.points),
            maxPoints: e.maxPoints != null ? roundPoints(e.maxPoints) : null,
            date: e.date || null,
            note: e.note || null,
          })),
        }
      : null;
  }

  const updated = await prisma.subject.update({
    where: { id },
    data,
    select: {
      id: true,
      name: true,
      emoji: true,
      color: true,
      type: true,
      examDate: true,
      sessionResult: true,
      sessionGrade: true,
      sessionNote: true,
      brs: true,
      questions: { select: { status: true } },
      tasks: { select: { status: true } },
    },
  });

  if (logClosed) {
    await prisma.progressLog.create({
      data: { userId: user.id, subjectId: id, type: "SUBJECT_CLOSED", value: logClosed },
    });
  }

  return mobileJson({
    subject: {
      id: updated.id,
      name: updated.name,
      emoji: updated.emoji,
      color: updated.color,
      type: updated.type,
      examDate: updated.examDate ? updated.examDate.toISOString() : null,
      sessionResult: updated.sessionResult,
      sessionGrade: updated.sessionGrade,
      sessionNote: updated.sessionNote,
      brs: parseBrs(updated.brs),
      questionsTotal: updated.questions.length,
      questionsLearned: updated.questions.filter((q) => q.status === "LEARNED").length,
      progress: subjectProgress({ questions: updated.questions, tasks: updated.tasks }),
    },
  });
}
