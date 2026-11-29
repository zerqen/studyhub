"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, FileText, Loader2, UploadCloud } from "lucide-react";
import { convertSubjectPdfsToTopics, syncUploadedPdfTopic } from "@/actions/lectures";
import { uploadFile } from "@/components/files/uploader";
import { cn, formatBytes } from "@/lib/utils";
import { Button } from "../ui/button";
import { Field, Select } from "../ui/field";
import { Segmented } from "../ui/page";
import { useToast } from "../ui/toast";

export type CourseOption = { id: string; name: string; emoji: string };
export type UnlinkedPdf = { id: string; originalName: string; size: number };

type FileResult = { name: string; status: "pending" | "uploading" | "parsing" | "done" | "error"; detail?: string };

export function PdfTopicImporter({
  courses,
  fixedCourseId,
  unlinkedPdfs = [],
  initialTab = "upload",
  onDone,
}: {
  courses?: CourseOption[];
  fixedCourseId?: string;
  unlinkedPdfs?: UnlinkedPdf[];
  initialTab?: "upload" | "existing";
  onDone?: () => void;
}) {
  const hasExisting = unlinkedPdfs.length > 0;
  const [tab, setTab] = useState<"upload" | "existing">(hasExisting && initialTab === "existing" ? "existing" : "upload");
  const [courseId, setCourseId] = useState(fixedCourseId ?? courses?.[0]?.id ?? "");
  const [mode, setMode] = useState<"auto" | "new">("auto");
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<FileResult[]>([]);
  const [selectedExisting, setSelectedExisting] = useState<Set<string>>(() => new Set(unlinkedPdfs.map((f) => f.id)));

  const toast = useToast();
  const router = useRouter();

  function addPickedFiles(list: FileList | null) {
    if (!list?.length) return;
    const pdfs = Array.from(list).filter((f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"));
    if (!pdfs.length) {
      toast.push("Нужны файлы в формате PDF", "err");
      return;
    }
    setFiles((prev) => {
      const seen = new Set(prev.map((p) => `${p.name}:${p.size}`));
      return [...prev, ...pdfs.filter((p) => !seen.has(`${p.name}:${p.size}`))];
    });
  }

  async function runUpload() {
    if (!courseId) {
      toast.push("Выбери предмет или направление", "err");
      return;
    }
    if (!files.length) return;
    setBusy(true);
    const nextResults: FileResult[] = files.map((f) => ({ name: f.name, status: "pending" }));
    setResults(nextResults);

    let created = 0;
    let updated = 0;
    let errors = 0;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const setItem = (patch: Partial<FileResult>) => {
        nextResults[i] = { ...nextResults[i], ...patch };
        setResults([...nextResults]);
      };

      try {
        setItem({ status: "uploading", detail: "Загружаю файл…" });
        const uploaded = await uploadFile(file, { subjectId: courseId });
        if (!uploaded.id) throw new Error("Не удалось получить ID загруженного файла");

        setItem({ status: "parsing", detail: "Извлекаю разделы §…" });
        const synced = await syncUploadedPdfTopic({
          subjectId: courseId,
          attachmentId: uploaded.id,
          mode,
        });
        if (!synced.ok) throw new Error(synced.error);

        const data = synced.data!;
        if (data.action === "created") created++;
        else updated++;

        setItem({
          status: "done",
          detail: `${data.action === "created" ? "Создана тема" : "Обновлена тема"} · ${data.sectionsCount} разд.`,
        });
      } catch (e) {
        errors++;
        setItem({ status: "error", detail: e instanceof Error ? e.message : "Ошибка" });
      }
    }

    setBusy(false);
    router.refresh();
    if (errors === 0) {
      toast.push(`Готово: создано ${created}, обновлено ${updated}`);
      onDone?.();
    } else {
      toast.push(`Обработано: ${created + updated}, ошибок: ${errors}`, "err");
    }
  }

  async function runConvertExisting() {
    if (!courseId || !selectedExisting.size) return;
    setBusy(true);
    const res = await convertSubjectPdfsToTopics(courseId, Array.from(selectedExisting));
    setBusy(false);
    if (!res.ok) {
      toast.push(res.error, "err");
      return;
    }
    toast.push(`Темы готовы: создано ${res.data?.created ?? 0}, обновлено ${res.data?.updated ?? 0}`);
    router.refresh();
    onDone?.();
  }

  return (
    <div className="space-y-4">
      {hasExisting ? (
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            ["upload", "Загрузить PDF"],
            ["existing", `Из файлов предмета (${unlinkedPdfs.length})`],
          ]}
          className="w-full [&>button]:flex-1"
        />
      ) : null}

      {!fixedCourseId && courses?.length ? (
        <Field label="Предмет или направление">
          <Select value={courseId} onChange={(e) => setCourseId(e.target.value)} disabled={busy}>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.emoji} {c.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}

      {tab === "upload" ? (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <span className="text-[13px] text-muted">Если тема уже есть</span>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setMode("auto")}
                className={cn(
                  "rounded-xl border px-3 py-2 text-left text-xs transition-colors",
                  mode === "auto" ? "border-accent bg-accent-soft text-fg" : "border-line hover:bg-subtle",
                )}
              >
                <div className="font-semibold">Обновлять совпавшие</div>
                <div className="mt-0.5 text-muted">Сохраняет галочки разделов § и конспект</div>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setMode("new")}
                className={cn(
                  "rounded-xl border px-3 py-2 text-left text-xs transition-colors",
                  mode === "new" ? "border-accent bg-accent-soft text-fg" : "border-line hover:bg-subtle",
                )}
              >
                <div className="font-semibold">Создавать новые темы</div>
                <div className="mt-0.5 text-muted">Каждый PDF добавится отдельной темой</div>
              </button>
            </div>
          </div>

          <label
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed px-5 py-6 text-center transition-colors",
              dragging ? "border-accent bg-accent/5" : "border-line hover:border-fg/20 hover:bg-subtle/40",
              busy && "pointer-events-none opacity-60",
            )}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              addPickedFiles(e.dataTransfer.files);
            }}
          >
            <input
              type="file"
              accept=".pdf,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => {
                addPickedFiles(e.target.files);
                e.currentTarget.value = "";
              }}
            />
            <UploadCloud className={cn("h-6 w-6", dragging ? "text-accent" : "text-muted")} />
            <span className="text-sm font-medium">Выбери или перетащи PDF-конспекты</span>
            <span className="text-xs text-muted">Можно выбрать сразу всю папку по предмету (до 15 МБ на файл)</span>
          </label>

          {files.length > 0 && results.length === 0 ? (
            <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-line bg-subtle/30 p-2">
              {files.map((f, idx) => (
                <div key={`${f.name}-${idx}`} className="flex items-center gap-2 rounded-lg bg-surface px-2.5 py-1.5 text-xs">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-accent" />
                  <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
                  <span className="shrink-0 text-muted">{formatBytes(f.size)}</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-muted hover:text-danger"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {results.length > 0 ? (
            <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-line bg-subtle/30 p-2">
              {results.map((r, idx) => (
                <div key={`${r.name}-${idx}`} className="flex items-center gap-2 rounded-lg bg-surface px-2.5 py-1.5 text-xs">
                  {r.status === "uploading" || r.status === "parsing" ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-accent" />
                  ) : r.status === "done" ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-success" />
                  ) : (
                    <FileText className={cn("h-3.5 w-3.5 shrink-0", r.status === "error" ? "text-danger" : "text-muted")} />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{r.name}</div>
                    {r.detail ? <div className={cn("truncate", r.status === "error" ? "text-danger" : "text-muted")}>{r.detail}</div> : null}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          <Button type="button" className="w-full" loading={busy} disabled={!files.length || !courseId} onClick={() => void runUpload()}>
            Импортировать {files.length ? `${files.length} PDF` : "PDF"}
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Выбрано {selectedExisting.size} из {unlinkedPdfs.length}</span>
            <button
              type="button"
              className="font-medium text-accent hover:underline"
              onClick={() =>
                setSelectedExisting(
                  selectedExisting.size === unlinkedPdfs.length ? new Set() : new Set(unlinkedPdfs.map((f) => f.id)),
                )
              }
            >
              {selectedExisting.size === unlinkedPdfs.length ? "Снять все" : "Выбрать все"}
            </button>
          </div>
          <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
            {unlinkedPdfs.map((pdf) => {
              const checked = selectedExisting.has(pdf.id);
              return (
                <label
                  key={pdf.id}
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-xs transition-colors",
                    checked ? "border-accent/50 bg-accent-soft/50" : "border-line hover:bg-subtle/50",
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedExisting((prev) => {
                        const next = new Set(prev);
                        if (next.has(pdf.id)) next.delete(pdf.id);
                        else next.add(pdf.id);
                        return next;
                      })
                    }
                  />
                  <FileText className="h-4 w-4 shrink-0 text-accent" />
                  <span className="min-w-0 flex-1 truncate font-medium">{pdf.originalName}</span>
                  <span className="shrink-0 text-muted">{formatBytes(pdf.size)}</span>
                </label>
              );
            })}
          </div>
          <Button
            type="button"
            className="w-full"
            loading={busy}
            disabled={!selectedExisting.size || !courseId}
            onClick={() => void runConvertExisting()}
          >
            Превратить в темы ({selectedExisting.size})
          </Button>
        </div>
      )}
    </div>
  );
}
