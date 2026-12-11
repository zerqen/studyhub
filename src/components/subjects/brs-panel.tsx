"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Award, Check, Pencil, Plus, Settings2, Trash2, X } from "lucide-react";
import { saveSubjectBrs } from "@/actions/subjects";
import { brsSummary, defaultBrs, formatPoints, roundPoints, type BrsData, type BrsEntry } from "@/lib/brs";
import { cn, formatDate } from "@/lib/utils";
import { Button } from "../ui/button";
import { Field, Input } from "../ui/field";
import { useToast } from "../ui/toast";

const uid = () => `brs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

function numOrNull(v: string): number | null {
  const s = v.trim().replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? roundPoints(n) : null;
}

export function BrsPanel({ subjectId, color, initial }: { subjectId: string; color: string; initial: BrsData | null }) {
  const [brs, setBrs] = useState<BrsData>(() => initial ?? defaultBrs());
  const [saving, setSaving] = useState(false);

  // Быстрое добавление баллов
  const [title, setTitle] = useState("");
  const [points, setPoints] = useState("");
  const [maxPoints, setMaxPoints] = useState("");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");

  // Редактирование существующей записи
  const [editId, setEditId] = useState<string | null>(null);
  const [eTitle, setETitle] = useState("");
  const [ePoints, setEPoints] = useState("");
  const [eMax, setEMax] = useState("");
  const [eDate, setEDate] = useState("");
  const [eNote, setENote] = useState("");

  // Настройка границ оценок
  const [configOpen, setConfigOpen] = useState(false);
  const [cMax, setCMax] = useState(String(brs.maxTotal));
  const [cCredit, setCCredit] = useState(brs.thresholds.credit != null ? String(brs.thresholds.credit) : "");
  const [c3, setC3] = useState(brs.thresholds.grade3 != null ? String(brs.thresholds.grade3) : "");
  const [c4, setC4] = useState(brs.thresholds.grade4 != null ? String(brs.thresholds.grade4) : "");
  const [c5, setC5] = useState(brs.thresholds.grade5 != null ? String(brs.thresholds.grade5) : "");

  const toast = useToast();
  const router = useRouter();
  const summary = brsSummary(brs);

  async function persist(next: BrsData, okMsg?: string) {
    const prev = brs;
    setBrs(next);
    setSaving(true);
    const res = await saveSubjectBrs(subjectId, next);
    setSaving(false);
    if (!res.ok) {
      setBrs(prev);
      toast.push(res.error, "err");
      return false;
    }
    if (res.data) setBrs(res.data);
    if (okMsg) toast.push(okMsg);
    router.refresh();
    return true;
  }

  async function addEntry(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim();
    const p = Number(points.trim().replace(",", "."));
    if (!t) return toast.push("Напиши название работы", "err");
    if (!Number.isFinite(p)) return toast.push("Укажи число баллов", "err");
    const entry: BrsEntry = {
      id: uid(),
      title: t,
      points: roundPoints(p),
      maxPoints: numOrNull(maxPoints),
      date: date || null,
      note: note.trim() || null,
    };
    const ok = await persist({ ...brs, enabled: true, entries: [entry, ...brs.entries] }, "Баллы добавлены");
    if (ok) {
      setTitle("");
      setPoints("");
      setMaxPoints("");
      setDate("");
      setNote("");
    }
  }

  function startEdit(entry: BrsEntry) {
    setEditId(entry.id);
    setETitle(entry.title);
    setEPoints(String(entry.points));
    setEMax(entry.maxPoints != null ? String(entry.maxPoints) : "");
    setEDate(entry.date ?? "");
    setENote(entry.note ?? "");
  }

  async function saveEdit() {
    if (!editId) return;
    const t = eTitle.trim();
    const p = Number(ePoints.trim().replace(",", "."));
    if (!t || !Number.isFinite(p)) return toast.push("Проверь название и баллы", "err");
    const entries = brs.entries.map((x) =>
      x.id === editId
        ? { ...x, title: t, points: roundPoints(p), maxPoints: numOrNull(eMax), date: eDate || null, note: eNote.trim() || null }
        : x,
    );
    const ok = await persist({ ...brs, enabled: true, entries }, "Запись обновлена");
    if (ok) setEditId(null);
  }

  async function removeEntry(id: string) {
    await persist({ ...brs, enabled: true, entries: brs.entries.filter((x) => x.id !== id) }, "Запись удалена");
  }

  function openConfig() {
    setCMax(String(brs.maxTotal));
    setCCredit(brs.thresholds.credit != null ? String(brs.thresholds.credit) : "");
    setC3(brs.thresholds.grade3 != null ? String(brs.thresholds.grade3) : "");
    setC4(brs.thresholds.grade4 != null ? String(brs.thresholds.grade4) : "");
    setC5(brs.thresholds.grade5 != null ? String(brs.thresholds.grade5) : "");
    setConfigOpen((v) => !v);
  }

  async function saveConfig(e: React.FormEvent) {
    e.preventDefault();
    const maxTotal = numOrNull(cMax);
    if (!maxTotal || maxTotal <= 0) return toast.push("Максимум должен быть больше 0", "err");
    const ok = await persist(
      {
        ...brs,
        enabled: true,
        maxTotal,
        thresholds: {
          credit: numOrNull(cCredit),
          grade3: numOrNull(c3),
          grade4: numOrNull(c4),
          grade5: numOrNull(c5),
        },
      },
      "Границы оценок сохранены",
    );
    if (ok) setConfigOpen(false);
  }

  const gradeTone =
    summary.currentGrade === 5 || summary.currentGrade === "CREDIT"
      ? "bg-success/15 text-success"
      : summary.currentGrade === 4
        ? "bg-accent-soft text-accent"
        : summary.currentGrade === 3
          ? "bg-warning/15 text-warning"
          : "bg-subtle text-muted";

  return (
    <section className="flex flex-col gap-4">
      {/* Сводная карточка + шкала с порогами */}
      <div className="card rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <span className="heading text-[32px] leading-none tabular-nums">
                {formatPoints(summary.total)}
              </span>
              <span className="text-base text-muted tabular-nums">/ {formatPoints(summary.maxTotal)} б.</span>
              <span className={cn("inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-xs font-semibold", gradeTone)}>
                <Award className="h-3.5 w-3.5" />
                {summary.currentLabel}
              </span>
            </div>
            <p className="text-sm text-muted">
              {summary.nextMilestone ? (
                <>
                  До <strong className="font-semibold text-fg">{summary.nextMilestone.label.toLowerCase()}</strong> ({formatPoints(summary.nextMilestone.min)} б.) осталось{" "}
                  <strong className="font-semibold text-fg tabular-nums">{formatPoints(summary.nextMilestone.remaining)} б.</strong>
                </>
              ) : summary.milestones.length ? (
                "Все установленные пороги пройдены!"
              ) : (
                "Укажи границы оценок, чтобы видеть, сколько баллов осталось до нужной оценки."
              )}
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={openConfig}>
            <Settings2 className="h-4 w-4" />
            {configOpen ? "Скрыть границы" : "Границы оценок"}
          </Button>
        </div>

        {/* Шкала прогресса с отметками границ */}
        <div className="mt-5">
          <div className="relative h-3 w-full overflow-hidden rounded-full bg-[#E7E3DA] dark:bg-subtle">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${summary.percent}%`, background: summary.passed ? "rgb(var(--success))" : color }}
            />
            {summary.milestones.map((m) => {
              const pos = Math.min(100, Math.max(0, (m.min / summary.maxTotal) * 100));
              return (
                <div
                  key={m.key}
                  className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-surface/90"
                  style={{ left: `${pos}%` }}
                  title={`${m.label}: ${formatPoints(m.min)} б.`}
                />
              );
            })}
          </div>
          {summary.milestones.length ? (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {summary.milestones.map((m) => {
                const reached = summary.total >= m.min;
                return (
                  <span
                    key={m.key}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs tabular-nums",
                      reached
                        ? "border-success/30 bg-success/10 font-medium text-success"
                        : "border-line bg-surface text-muted",
                    )}
                  >
                    {reached ? <Check className="h-3 w-3" /> : null}
                    {m.short}: от {formatPoints(m.min)} б.
                  </span>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* Настройка границ оценок */}
        {configOpen ? (
          <form onSubmit={saveConfig} className="mt-4 border-t border-line pt-4">
            <div className="mb-3 text-xs text-muted">
              Установи свои пороги оценок (оставь поле пустым, если порог не нужен).
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <Field label="Макс. баллов">
                <Input value={cMax} onChange={(e) => setCMax(e.target.value)} inputMode="decimal" placeholder="100" required />
              </Field>
              <Field label="Зачёт / допуск">
                <Input value={cCredit} onChange={(e) => setCCredit(e.target.value)} inputMode="decimal" placeholder="необяз." />
              </Field>
              <Field label="На «3»">
                <Input value={c3} onChange={(e) => setC3(e.target.value)} inputMode="decimal" placeholder="60" />
              </Field>
              <Field label="На «4»">
                <Input value={c4} onChange={(e) => setC4(e.target.value)} inputMode="decimal" placeholder="75" />
              </Field>
              <Field label="На «5»">
                <Input value={c5} onChange={(e) => setC5(e.target.value)} inputMode="decimal" placeholder="85" />
              </Field>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setConfigOpen(false)}>
                Отмена
              </Button>
              <Button type="submit" size="sm" loading={saving}>
                Сохранить границы
              </Button>
            </div>
          </form>
        ) : null}
      </div>

      {/* Форма быстрого добавления баллов */}
      <form onSubmit={addEntry} className="card rounded-2xl p-4 sm:p-5">
        <div className="mb-3 text-sm font-semibold">Добавить баллы</div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,2fr)_110px_110px_140px]">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Например: Лаба №3, КР №1, Посещаемость"
            maxLength={120}
            aria-label="За что баллы"
          />
          <Input
            value={points}
            onChange={(e) => setPoints(e.target.value)}
            inputMode="decimal"
            placeholder="Баллы (+8)"
            aria-label="Набранные баллы"
          />
          <Input
            value={maxPoints}
            onChange={(e) => setMaxPoints(e.target.value)}
            inputMode="decimal"
            placeholder="Из (необяз.)"
            aria-label="Максимум за работу"
          />
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label="Дата"
          />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Комментарий (необязательно)"
            maxLength={300}
            className="min-w-[200px] flex-1"
            aria-label="Комментарий"
          />
          <Button type="submit" size="sm" loading={saving} className="h-10 px-4">
            <Plus className="h-4 w-4" /> Добавить
          </Button>
        </div>
      </form>

      {/* История начислений */}
      <div className="card overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-line px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted sm:px-5">
          <span>Начисления</span>
          <span className="tabular-nums">{brs.entries.length}</span>
        </div>
        {brs.entries.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-muted">
            Пока нет записей. Добавь баллы за лабы, контрольные, ДЗ или посещаемость выше — или попроси ИИ-ассистента.
          </div>
        ) : (
          <ul className="divide-y divide-[#ECE8DF] dark:divide-line">
            {brs.entries.map((entry) => {
              const editing = editId === entry.id;
              if (editing) {
                return (
                  <li key={entry.id} className="flex flex-col gap-2 bg-subtle/40 px-4 py-3 sm:px-5">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,2fr)_95px_95px_135px]">
                      <Input value={eTitle} onChange={(e) => setETitle(e.target.value)} placeholder="Название" />
                      <Input value={ePoints} onChange={(e) => setEPoints(e.target.value)} inputMode="decimal" placeholder="Баллы" />
                      <Input value={eMax} onChange={(e) => setEMax(e.target.value)} inputMode="decimal" placeholder="Из" />
                      <Input type="date" value={eDate} onChange={(e) => setEDate(e.target.value)} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input value={eNote} onChange={(e) => setENote(e.target.value)} placeholder="Комментарий" className="flex-1" />
                      <Button type="button" size="sm" onClick={() => void saveEdit()} loading={saving}>
                        <Check className="h-3.5 w-3.5" /> Сохранить
                      </Button>
                      <Button type="button" variant="secondary" size="sm" onClick={() => setEditId(null)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </li>
                );
              }
              return (
                <li key={entry.id} className="flex items-center gap-3 px-4 py-3 text-sm sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium leading-snug">{entry.title}</div>
                    {entry.date || entry.note ? (
                      <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted">
                        {entry.date ? <span>{formatDate(entry.date, "d MMM yyyy").replace(".", "")}</span> : null}
                        {entry.note ? <span>{entry.note}</span> : null}
                      </div>
                    ) : null}
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <span className={cn("font-semibold", entry.points >= 0 ? "text-fg" : "text-danger")}>
                      {entry.points > 0 ? `+${formatPoints(entry.points)}` : formatPoints(entry.points)}
                    </span>
                    {entry.maxPoints != null ? (
                      <span className="text-xs text-muted"> / {formatPoints(entry.maxPoints)}</span>
                    ) : (
                      <span className="text-xs text-muted"> б.</span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(entry)}
                      className="rounded-lg p-1.5 text-muted transition-colors hover:bg-subtle hover:text-fg"
                      aria-label="Редактировать"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeEntry(entry.id)}
                      className="rounded-lg p-1.5 text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                      aria-label="Удалить"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
