import { useState } from "react";
import { Award, Check, Pencil, Plus, Settings2, Trash2, X } from "lucide-react";
import type { BrsData, BrsEntry } from "../../electron/types";
import { brsSummary, defaultBrs, formatPoints, roundPoints } from "../lib/brs";
import { formatShortDate } from "../lib/date";

const uid = () => `brs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

function numOrNull(v: string): number | null {
  const s = v.trim().replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? roundPoints(n) : null;
}

export function BrsSection({
  color,
  initial,
  onSave,
}: {
  color: string;
  initial: BrsData | null | undefined;
  onSave: (brs: BrsData) => void;
}) {
  const brs = initial ?? defaultBrs();
  const summary = brsSummary(brs);

  const [title, setTitle] = useState("");
  const [points, setPoints] = useState("");
  const [maxPoints, setMaxPoints] = useState("");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");

  const [editId, setEditId] = useState<string | null>(null);
  const [eTitle, setETitle] = useState("");
  const [ePoints, setEPoints] = useState("");
  const [eMax, setEMax] = useState("");
  const [eDate, setEDate] = useState("");
  const [eNote, setENote] = useState("");

  const [configOpen, setConfigOpen] = useState(false);
  const [cMax, setCMax] = useState(String(brs.maxTotal));
  const [cCredit, setCCredit] = useState(brs.thresholds.credit != null ? String(brs.thresholds.credit) : "");
  const [c3, setC3] = useState(brs.thresholds.grade3 != null ? String(brs.thresholds.grade3) : "");
  const [c4, setC4] = useState(brs.thresholds.grade4 != null ? String(brs.thresholds.grade4) : "");
  const [c5, setC5] = useState(brs.thresholds.grade5 != null ? String(brs.thresholds.grade5) : "");

  function addEntry(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim();
    const p = Number(points.trim().replace(",", "."));
    if (!t || !Number.isFinite(p)) return;
    const entry: BrsEntry = {
      id: uid(),
      title: t,
      points: roundPoints(p),
      maxPoints: numOrNull(maxPoints),
      date: date || null,
      note: note.trim() || null,
    };
    onSave({ ...brs, enabled: true, entries: [entry, ...brs.entries] });
    setTitle("");
    setPoints("");
    setMaxPoints("");
    setDate("");
    setNote("");
  }

  function startEdit(entry: BrsEntry) {
    setEditId(entry.id);
    setETitle(entry.title);
    setEPoints(String(entry.points));
    setEMax(entry.maxPoints != null ? String(entry.maxPoints) : "");
    setEDate(entry.date ?? "");
    setENote(entry.note ?? "");
  }

  function saveEdit() {
    if (!editId) return;
    const t = eTitle.trim();
    const p = Number(ePoints.trim().replace(",", "."));
    if (!t || !Number.isFinite(p)) return;
    const entries = brs.entries.map((x) =>
      x.id === editId
        ? { ...x, title: t, points: roundPoints(p), maxPoints: numOrNull(eMax), date: eDate || null, note: eNote.trim() || null }
        : x,
    );
    onSave({ ...brs, enabled: true, entries });
    setEditId(null);
  }

  function saveConfig(e: React.FormEvent) {
    e.preventDefault();
    const maxTotal = numOrNull(cMax);
    if (!maxTotal || maxTotal <= 0) return;
    onSave({
      ...brs,
      enabled: true,
      maxTotal,
      thresholds: {
        credit: numOrNull(cCredit),
        grade3: numOrNull(c3),
        grade4: numOrNull(c4),
        grade5: numOrNull(c5),
      },
    });
    setConfigOpen(false);
  }

  const gradeCls =
    summary.currentGrade === 5 || summary.currentGrade === "CREDIT"
      ? "bg-success/15 text-success"
      : summary.currentGrade === 4
        ? "bg-accent-soft text-accent"
        : summary.currentGrade === 3
          ? "bg-urgent-soft text-urgent"
          : "bg-subtle text-muted";

  return (
    <div className="space-y-4">
      <div className="card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="heading text-3xl tabular-nums">{formatPoints(summary.total)}</span>
              <span className="text-sm text-muted tabular-nums">/ {formatPoints(summary.maxTotal)} б.</span>
              <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${gradeCls}`}>
                <Award className="h-3.5 w-3.5" />
                {summary.currentLabel}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted">
              {summary.nextMilestone ? (
                <>
                  До <strong className="text-fg">{summary.nextMilestone.label.toLowerCase()}</strong> ({formatPoints(summary.nextMilestone.min)} б.) осталось{" "}
                  <strong className="text-fg tabular-nums">{formatPoints(summary.nextMilestone.remaining)} б.</strong>
                </>
              ) : summary.milestones.length ? (
                "Все установленные пороги пройдены!"
              ) : (
                "Задай границы оценок, чтобы видеть остаток баллов"
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setCMax(String(brs.maxTotal));
              setCCredit(brs.thresholds.credit != null ? String(brs.thresholds.credit) : "");
              setC3(brs.thresholds.grade3 != null ? String(brs.thresholds.grade3) : "");
              setC4(brs.thresholds.grade4 != null ? String(brs.thresholds.grade4) : "");
              setC5(brs.thresholds.grade5 != null ? String(brs.thresholds.grade5) : "");
              setConfigOpen((v) => !v);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-medium hover:border-accent/50"
          >
            <Settings2 className="h-3.5 w-3.5" />
            {configOpen ? "Скрыть границы" : "Границы оценок"}
          </button>
        </div>

        <div className="relative mt-4 h-2.5 w-full overflow-hidden rounded-full bg-subtle">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{ width: `${summary.percent}%`, background: summary.passed ? "rgb(var(--success))" : color }}
          />
          {summary.milestones.map((m) => (
            <div
              key={m.key}
              className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-surface/90"
              style={{ left: `${Math.min(100, Math.max(0, (m.min / summary.maxTotal) * 100))}%` }}
            />
          ))}
        </div>
        {summary.milestones.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {summary.milestones.map((m) => {
              const reached = summary.total >= m.min;
              return (
                <span
                  key={m.key}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs tabular-nums ${
                    reached ? "border-success/30 bg-success/10 font-medium text-success" : "border-line text-muted"
                  }`}
                >
                  {reached ? <Check className="h-3 w-3" /> : null}
                  {m.short}: от {formatPoints(m.min)} б.
                </span>
              );
            })}
          </div>
        ) : null}

        {configOpen ? (
          <form onSubmit={saveConfig} className="mt-4 border-t border-line pt-3">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <label className="text-xs text-muted">
                Макс. баллов
                <input
                  value={cMax}
                  onChange={(e) => setCMax(e.target.value)}
                  className="mt-1 h-8 w-full rounded-lg border border-line bg-bg/50 px-2.5 text-sm text-fg outline-none focus:border-accent"
                />
              </label>
              <label className="text-xs text-muted">
                Зачёт
                <input
                  value={cCredit}
                  onChange={(e) => setCCredit(e.target.value)}
                  placeholder="необяз."
                  className="mt-1 h-8 w-full rounded-lg border border-line bg-bg/50 px-2.5 text-sm text-fg outline-none focus:border-accent"
                />
              </label>
              <label className="text-xs text-muted">
                На «3»
                <input
                  value={c3}
                  onChange={(e) => setC3(e.target.value)}
                  placeholder="60"
                  className="mt-1 h-8 w-full rounded-lg border border-line bg-bg/50 px-2.5 text-sm text-fg outline-none focus:border-accent"
                />
              </label>
              <label className="text-xs text-muted">
                На «4»
                <input
                  value={c4}
                  onChange={(e) => setC4(e.target.value)}
                  placeholder="75"
                  className="mt-1 h-8 w-full rounded-lg border border-line bg-bg/50 px-2.5 text-sm text-fg outline-none focus:border-accent"
                />
              </label>
              <label className="text-xs text-muted">
                На «5»
                <input
                  value={c5}
                  onChange={(e) => setC5(e.target.value)}
                  placeholder="85"
                  className="mt-1 h-8 w-full rounded-lg border border-line bg-bg/50 px-2.5 text-sm text-fg outline-none focus:border-accent"
                />
              </label>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setConfigOpen(false)} className="rounded-lg border border-line px-3 py-1 text-xs">
                Отмена
              </button>
              <button type="submit" className="rounded-lg bg-accent px-3 py-1 text-xs font-medium text-accent-fg">
                Сохранить границы
              </button>
            </div>
          </form>
        ) : null}
      </div>

      <form onSubmit={addEntry} className="card space-y-2.5 p-4">
        <div className="text-sm font-semibold">Добавить баллы</div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,2fr)_95px_95px_135px]">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Лаба №3, КР №1, Посещаемость…"
            className="h-9 rounded-xl border border-line bg-bg/50 px-3 text-sm outline-none focus:border-accent"
          />
          <input
            value={points}
            onChange={(e) => setPoints(e.target.value)}
            placeholder="Баллы"
            className="h-9 rounded-xl border border-line bg-bg/50 px-3 text-sm outline-none focus:border-accent"
          />
          <input
            value={maxPoints}
            onChange={(e) => setMaxPoints(e.target.value)}
            placeholder="Из (необ.)"
            className="h-9 rounded-xl border border-line bg-bg/50 px-3 text-sm outline-none focus:border-accent"
          />
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-9 rounded-xl border border-line bg-bg/50 px-3 text-sm outline-none focus:border-accent"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Комментарий (необязательно)"
            className="h-9 min-w-[180px] flex-1 rounded-xl border border-line bg-bg/50 px-3 text-sm outline-none focus:border-accent"
          />
          <button
            type="submit"
            disabled={!title.trim() || !points.trim()}
            className="inline-flex h-9 items-center gap-1 rounded-xl bg-accent px-4 text-sm font-medium text-accent-fg disabled:opacity-40"
          >
            <Plus className="h-4 w-4" /> Добавить
          </button>
        </div>
      </form>

      <div className="card divide-y divide-line">
        {brs.entries.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">Начислений пока нет</p>
        ) : (
          brs.entries.map((entry) =>
            editId === entry.id ? (
              <div key={entry.id} className="space-y-2 bg-subtle/40 p-3.5">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,2fr)_85px_85px_130px]">
                  <input value={eTitle} onChange={(e) => setETitle(e.target.value)} className="h-8 rounded-lg border border-line bg-surface px-2.5 text-sm" />
                  <input value={ePoints} onChange={(e) => setEPoints(e.target.value)} className="h-8 rounded-lg border border-line bg-surface px-2.5 text-sm" />
                  <input value={eMax} onChange={(e) => setEMax(e.target.value)} placeholder="Из" className="h-8 rounded-lg border border-line bg-surface px-2.5 text-sm" />
                  <input type="date" value={eDate} onChange={(e) => setEDate(e.target.value)} className="h-8 rounded-lg border border-line bg-surface px-2.5 text-sm" />
                </div>
                <div className="flex gap-2">
                  <input value={eNote} onChange={(e) => setENote(e.target.value)} placeholder="Комментарий" className="h-8 flex-1 rounded-lg border border-line bg-surface px-2.5 text-sm" />
                  <button type="button" onClick={saveEdit} className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent px-3 text-xs font-medium text-accent-fg">
                    <Check className="h-3.5 w-3.5" /> Сохранить
                  </button>
                  <button type="button" onClick={() => setEditId(null)} className="grid h-8 w-8 place-items-center rounded-lg border border-line">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div key={entry.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{entry.title}</div>
                  {entry.date || entry.note ? (
                    <div className="text-xs text-muted">
                      {[entry.date ? formatShortDate(entry.date) : null, entry.note].filter(Boolean).join(" · ")}
                    </div>
                  ) : null}
                </div>
                <div className="shrink-0 tabular-nums font-semibold">
                  {entry.points > 0 ? `+${formatPoints(entry.points)}` : formatPoints(entry.points)}
                  {entry.maxPoints != null ? <span className="font-normal text-muted"> / {formatPoints(entry.maxPoints)}</span> : <span className="font-normal text-muted"> б.</span>}
                </div>
                <button type="button" onClick={() => startEdit(entry)} className="rounded-lg p-1.5 text-muted hover:bg-subtle hover:text-fg">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onSave({ ...brs, enabled: true, entries: brs.entries.filter((x) => x.id !== entry.id) })}
                  className="rounded-lg p-1.5 text-muted hover:bg-danger/10 hover:text-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ),
          )
        )}
      </div>
    </div>
  );
}
