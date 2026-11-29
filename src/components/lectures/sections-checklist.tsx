"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ListChecks, ListTree, Pencil, Plus, Trash2 } from "lucide-react";
import { extractLecturePdfOutline, updateLectureSections } from "@/actions/lectures";
import type { LectureStatus } from "@/lib/constants";
import type { TopicSection } from "@/lib/pdf-outline";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { useToast } from "../ui/toast";

export function SectionsChecklist({
  lectureId,
  sections,
  color,
  hasPdf,
  onUpdated,
}: {
  lectureId: string;
  sections: TopicSection[];
  color: string;
  hasPdf: boolean;
  onUpdated: (res: { sections: TopicSection[]; status?: LectureStatus }) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [busyExtract, setBusyExtract] = useState(false);
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  const toast = useToast();

  const done = sections.filter((s) => s.done).length;
  const total = sections.length;
  const pct = total ? Math.round((done / total) * 100) : 0;

  async function saveList(next: TopicSection[]) {
    const prev = sections;
    onUpdated({ sections: next });
    setSaving(true);
    const res = await updateLectureSections(lectureId, next);
    setSaving(false);
    if (!res.ok) {
      onUpdated({ sections: prev });
      toast.push(res.error, "err");
      return;
    }
    if (res.data) onUpdated({ sections: res.data.sections, status: res.data.status });
    router.refresh();
  }

  async function addSection(e: React.FormEvent) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    setNewTitle("");
    const next: TopicSection[] = [...sections, { id: `custom-${Date.now()}`, title, done: false }];
    await saveList(next);
  }

  async function extractFromPdf() {
    setBusyExtract(true);
    const res = await extractLecturePdfOutline(lectureId);
    setBusyExtract(false);
    if (!res.ok) return toast.push(res.error, "err");
    if (res.data) onUpdated({ sections: res.data.sections });
    toast.push(`Добавлено разделов: ${res.data?.sections.length ?? 0}`);
    router.refresh();
  }

  return (
    <section className="card">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <ListChecks className="h-4 w-4 text-muted" />
          <h2 className="text-sm font-semibold">План темы</h2>
          {total > 0 ? (
            <span className="text-xs font-medium tabular-nums text-muted">
              {done}/{total}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          {saving ? <span className="text-[11px] text-muted">Сохраняю…</span> : null}
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className={cn(
              "inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs transition-colors",
              editing ? "bg-accent-soft text-accent" : "text-muted hover:bg-subtle hover:text-fg",
            )}
          >
            {editing ? <Check className="h-3 w-3" /> : <Pencil className="h-3 w-3" />}
            {editing ? "Готово" : "Правка"}
          </button>
        </div>
      </div>

      {total > 0 ? (
        <div className="h-1 bg-subtle">
          <div
            className="h-full transition-[width] duration-300"
            style={{ width: `${pct}%`, background: pct === 100 ? "rgb(var(--success))" : color }}
          />
        </div>
      ) : null}

      <div className="p-2.5">
        {total === 0 ? (
          <div className="space-y-2 px-1.5 py-2">
            <p className="text-xs text-muted">Разделы § ещё не добавлены — можно извлечь из PDF или вписать свои пункты.</p>
            {hasPdf ? (
              <Button size="sm" variant="secondary" className="w-full" loading={busyExtract} onClick={() => void extractFromPdf()}>
                <ListTree className="h-3.5 w-3.5" /> Извлечь разделы из PDF
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="space-y-1">
            {sections.map((sec) => (
              <li key={sec.id} className="group flex items-start gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-subtle/60">
                {editing ? (
                  <>
                    <input
                      type="text"
                      value={sec.title}
                      onChange={(e) => {
                        const val = e.target.value;
                        onUpdated({ sections: sections.map((s) => (s.id === sec.id ? { ...s, title: val } : s)) });
                      }}
                      onBlur={() => {
                        const trimmed = sec.title.trim();
                        if (!trimmed) return;
                        void saveList(sections.map((s) => (s.id === sec.id ? { ...s, title: trimmed } : s)));
                      }}
                      className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 py-1 text-xs outline-none focus:border-accent"
                    />
                    <button
                      type="button"
                      onClick={() => void saveList(sections.filter((s) => s.id !== sec.id))}
                      className="mt-1 text-muted hover:text-danger"
                      aria-label="Удалить раздел"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <label className="flex flex-1 cursor-pointer items-start gap-2.5 text-[13px] leading-snug">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={sec.done}
                      onChange={() => void saveList(sections.map((s) => (s.id === sec.id ? { ...s, done: !s.done } : s)))}
                    />
                    <span className={cn(sec.done && "text-muted line-through")}>{sec.title}</span>
                  </label>
                )}
              </li>
            ))}
          </ul>
        )}

        {(editing || total === 0) ? (
          <form onSubmit={addSection} className="mt-2 flex gap-1.5 border-t border-line/70 pt-2">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Новый пункт плана…"
              className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 text-xs outline-none focus:border-accent"
            />
            <Button type="submit" size="sm" variant="secondary" disabled={!newTitle.trim()}>
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </form>
        ) : null}
      </div>
    </section>
  );
}
