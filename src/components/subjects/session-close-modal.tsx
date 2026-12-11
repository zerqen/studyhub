"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { setSubjectSession } from "@/actions/subjects";
import { SESSION_RESULTS, type SessionResult } from "@/lib/session-status";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { Field, Input } from "../ui/field";
import { Modal } from "../ui/modal";
import { useToast } from "../ui/toast";

export function SessionCloseModal({
  open,
  onClose,
  subjectId,
  subjectName,
  subjectType,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  subjectId: string;
  subjectName: string;
  subjectType: string;
  initial: { sessionResult: string | null; sessionGrade: number | null; sessionNote: string | null };
}) {
  const defaultResult: SessionResult =
    initial.sessionResult === "AUTO" || initial.sessionResult === "CREDIT" || initial.sessionResult === "PASSED"
      ? initial.sessionResult
      : subjectType === "CREDIT"
        ? "CREDIT"
        : "AUTO";

  const [result, setResult] = useState<SessionResult>(defaultResult);
  const [grade, setGrade] = useState<number | null>(initial.sessionGrade ?? (defaultResult === "CREDIT" ? null : 5));
  const [note, setNote] = useState(initial.sessionNote ?? "");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const router = useRouter();

  const needsGrade = result !== "CREDIT";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await setSubjectSession(subjectId, {
      sessionResult: result,
      sessionGrade: needsGrade ? grade : null,
      sessionNote: note.trim() || null,
    });
    setBusy(false);
    if (!res.ok) return toast.push(res.error, "err");
    toast.push("Предмет отмечен как закрытый к сессии");
    onClose();
    router.refresh();
  }

  async function reopen() {
    setBusy(true);
    const res = await setSubjectSession(subjectId, {
      sessionResult: null,
      sessionGrade: null,
      sessionNote: null,
    });
    setBusy(false);
    if (!res.ok) return toast.push(res.error, "err");
    toast.push("Отметка о закрытии снята");
    onClose();
    router.refresh();
  }

  return (
    <Modal open={open} onClose={onClose} title="Закрыть к сессии" description={subjectName}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <span className="text-[13px] text-[#424655] dark:text-fg/80">Результат</span>
          <div className="grid grid-cols-3 gap-2">
            {SESSION_RESULTS.map((r) => (
              <button
                key={r.value}
                type="button"
                onClick={() => {
                  setResult(r.value);
                  if (r.value === "CREDIT") setGrade(null);
                  else if (grade === null) setGrade(5);
                }}
                className={cn(
                  "flex h-11 items-center justify-center rounded-xl border text-sm font-medium transition-colors",
                  result === r.value
                    ? "border-success bg-success/10 text-success"
                    : "border-line bg-surface text-fg hover:bg-subtle",
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {needsGrade ? (
          <div className="flex flex-col gap-2">
            <span className="text-[13px] text-[#424655] dark:text-fg/80">Оценка</span>
            <div className="grid grid-cols-4 gap-2">
              {[5, 4, 3, null].map((g) => (
                <button
                  key={String(g)}
                  type="button"
                  onClick={() => setGrade(g)}
                  className={cn(
                    "flex h-10 items-center justify-center rounded-xl border text-sm font-semibold transition-colors",
                    grade === g
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-line bg-surface text-fg hover:bg-subtle",
                  )}
                >
                  {g ?? "Без"}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <Field label="Комментарий (необязательно)">
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={240}
            placeholder="Например: по баллам БРС, за все лабы, досрочно"
          />
        </Field>

        <div className="flex flex-wrap gap-2 pt-1">
          <Button type="submit" loading={busy} className="h-11 flex-1 rounded-xl">
            <CheckCircle2 className="h-4 w-4" /> Сохранить
          </Button>
          {initial.sessionResult ? (
            <Button type="button" variant="secondary" loading={busy} onClick={() => void reopen()} className="h-11 rounded-xl">
              Снять отметку
            </Button>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
