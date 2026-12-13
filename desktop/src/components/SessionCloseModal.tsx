import { useState } from "react";
import { CheckCircle2, X } from "lucide-react";
import type { SubjectDto } from "../../electron/types";
import { SESSION_RESULTS, type SessionResult } from "../lib/brs";

export function SessionCloseModal({
  subject,
  onClose,
  onSave,
}: {
  subject: SubjectDto;
  onClose: () => void;
  onSave: (patch: { sessionResult: string | null; sessionGrade: number | null; sessionNote: string | null }) => void;
}) {
  const initialResult: SessionResult =
    subject.sessionResult === "AUTO" || subject.sessionResult === "CREDIT" || subject.sessionResult === "PASSED"
      ? subject.sessionResult
      : subject.type === "CREDIT"
        ? "CREDIT"
        : "AUTO";

  const [result, setResult] = useState<SessionResult>(initialResult);
  const [grade, setGrade] = useState<number | null>(subject.sessionGrade ?? (initialResult === "CREDIT" ? null : 5));
  const [note, setNote] = useState(subject.sessionNote ?? "");

  const needsGrade = result !== "CREDIT";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    onSave({
      sessionResult: result,
      sessionGrade: needsGrade ? grade : null,
      sessionNote: note.trim() || null,
    });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="card w-full max-w-md overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div>
            <h2 className="heading text-xl">Закрыть к сессии</h2>
            <p className="text-xs text-muted">{subject.emoji} {subject.name}</p>
          </div>
          <button type="button" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-subtle">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={submit} className="space-y-4 p-5">
          <div>
            <div className="mb-2 text-xs text-muted">Результат</div>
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
                  className={`h-10 rounded-xl border text-sm font-medium ${
                    result === r.value ? "border-success bg-success/10 text-success" : "border-line hover:bg-subtle"
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {needsGrade ? (
            <div>
              <div className="mb-2 text-xs text-muted">Оценка</div>
              <div className="grid grid-cols-4 gap-2">
                {[5, 4, 3, null].map((g) => (
                  <button
                    key={String(g)}
                    type="button"
                    onClick={() => setGrade(g)}
                    className={`h-9 rounded-xl border text-sm font-semibold ${
                      grade === g ? "border-accent bg-accent-soft text-accent" : "border-line hover:bg-subtle"
                    }`}
                  >
                    {g ?? "Без"}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <label className="block text-xs text-muted">
            Комментарий (необязательно)
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={240}
              placeholder="По баллам БРС, за все лабы…"
              className="mt-1.5 h-9 w-full rounded-xl border border-line bg-bg/50 px-3 text-sm text-fg outline-none focus:border-accent"
            />
          </label>

          <div className="flex gap-2 pt-1">
            <button
              type="submit"
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent text-sm font-medium text-accent-fg hover:opacity-95"
            >
              <CheckCircle2 className="h-4 w-4" /> Сохранить
            </button>
            {subject.sessionResult ? (
              <button
                type="button"
                onClick={() => {
                  onSave({ sessionResult: null, sessionGrade: null, sessionNote: null });
                  onClose();
                }}
                className="h-10 rounded-xl border border-line px-3.5 text-sm hover:bg-subtle"
              >
                Снять
              </button>
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}
