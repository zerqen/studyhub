"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, Download, ExternalLink, FileText, FileUp, ListTree, Loader2, Maximize2, Sparkles, X } from "lucide-react";
import { extractLecturePdfOutline, extractLecturePdfText, syncUploadedPdfTopic } from "@/actions/lectures";
import type { TopicSection } from "@/lib/pdf-outline";
import { cn, formatBytes } from "@/lib/utils";
import { Button } from "../ui/button";
import { useToast } from "../ui/toast";
import { uploadFile } from "../files/uploader";

export type PdfAttachment = { id: string; originalName: string; size: number };

export function PdfReader({
  lectureId,
  subjectId,
  pdfs,
  aiEnabled,
  onOutlineExtracted,
  onGenerateFromText,
}: {
  lectureId: string;
  subjectId: string;
  pdfs: PdfAttachment[];
  aiEnabled: boolean;
  onOutlineExtracted: (sections: TopicSection[]) => void;
  onGenerateFromText: (text: string, filename: string) => void;
}) {
  const [activeId, setActiveId] = useState(pdfs[0]?.id ?? "");
  const [collapsed, setCollapsed] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [busyOutline, setBusyOutline] = useState(false);
  const [busyText, setBusyText] = useState(false);
  const [busyUpload, setBusyUpload] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const toast = useToast();

  const active = pdfs.find((p) => p.id === activeId) ?? pdfs[0];
  if (!active) return null;

  async function extractOutline() {
    setBusyOutline(true);
    const res = await extractLecturePdfOutline(lectureId, active.id);
    setBusyOutline(false);
    if (!res.ok) return toast.push(res.error, "err");
    if (res.data) onOutlineExtracted(res.data.sections);
    toast.push(`Разделы обновлены (${res.data?.sections.length ?? 0})`);
    router.refresh();
  }

  async function prepareQuestions() {
    setBusyText(true);
    const res = await extractLecturePdfText(lectureId, active.id);
    setBusyText(false);
    if (!res.ok) return toast.push(res.error, "err");
    if (res.data) onGenerateFromText(res.data.text, res.data.filename);
  }

  async function uploadReplacement(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setBusyUpload(true);
    try {
      const uploaded = await uploadFile(file, { subjectId, lectureId });
      if (uploaded.id) {
        const synced = await syncUploadedPdfTopic({
          subjectId,
          attachmentId: uploaded.id,
          mode: "auto",
          targetLectureId: lectureId,
        });
        if (!synced.ok) throw new Error(synced.error);
        setActiveId(uploaded.id);
      }
      toast.push("PDF добавлен и разделы § обновлены");
      router.refresh();
    } catch (e) {
      toast.push(e instanceof Error ? e.message : "Ошибка загрузки", "err");
    } finally {
      setBusyUpload(false);
    }
  }

  const src = `/api/files/${active.id}#view=FitH`;

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-accent" />
          <h2 className="truncate text-sm font-semibold">{active.originalName}</h2>
          <span className="shrink-0 text-xs text-muted">{formatBytes(active.size)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {aiEnabled ? (
            <Button size="sm" variant="secondary" loading={busyText} onClick={() => void prepareQuestions()} title="Извлечь текст PDF и сделать карточки">
              {!busyText ? <Sparkles className="h-3.5 w-3.5 text-accent" /> : null}
              Вопросы из PDF
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" loading={busyOutline} onClick={() => void extractOutline()} title="Обновить чеклист разделов из PDF с сохранением галочек">
            {!busyOutline ? <ListTree className="h-3.5 w-3.5" /> : null}
            План §
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => {
              void uploadReplacement(e.target.files);
              e.currentTarget.value = "";
            }}
          />
          <Button size="sm" variant="ghost" loading={busyUpload} onClick={() => inputRef.current?.click()} title="Загрузить обновлённый PDF">
            {!busyUpload ? <FileUp className="h-3.5 w-3.5" /> : null}
            Обновить PDF
          </Button>
          <a
            href={`/api/files/${active.id}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-muted transition-colors hover:bg-subtle hover:text-fg"
            title="Открыть в новой вкладке"
            aria-label="Открыть в новой вкладке"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <a
            href={`/api/files/${active.id}?download=1`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-muted transition-colors hover:bg-subtle hover:text-fg"
            title="Скачать PDF"
            aria-label="Скачать PDF"
          >
            <Download className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={() => setFullscreen(true)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-muted transition-colors hover:bg-subtle hover:text-fg"
            title="На весь экран"
            aria-label="На весь экран"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-muted transition-colors hover:bg-subtle hover:text-fg"
            title={collapsed ? "Показать PDF" : "Свернуть PDF"}
            aria-label={collapsed ? "Показать PDF" : "Свернуть PDF"}
          >
            {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {pdfs.length > 1 ? (
        <div className="flex flex-wrap gap-1.5 border-b border-line bg-subtle/40 px-4 py-2">
          {pdfs.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActiveId(p.id)}
              className={cn(
                "max-w-[14rem] truncate rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                p.id === active.id ? "bg-surface text-fg shadow-card" : "text-muted hover:text-fg",
              )}
            >
              {p.originalName}
            </button>
          ))}
        </div>
      ) : null}

      {!collapsed ? (
        <div className="bg-subtle/20 p-2 sm:p-3">
          <iframe
            key={active.id}
            src={src}
            title={active.originalName}
            className="h-[68vh] min-h-[420px] w-full rounded-xl border border-line bg-white"
          />
        </div>
      ) : null}

      {fullscreen ? (
        <div className="fixed inset-0 z-50 flex flex-col bg-bg/95 backdrop-blur-sm" role="dialog" aria-label={active.originalName}>
          <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-2.5">
            <span className="truncate text-sm font-semibold">{active.originalName}</span>
            <div className="flex items-center gap-2">
              {aiEnabled ? (
                <Button size="sm" variant="secondary" loading={busyText} onClick={() => void prepareQuestions()}>
                  {busyText ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-accent" />}
                  Вопросы из PDF
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" onClick={() => setFullscreen(false)}>
                <X className="h-4 w-4" /> Закрыть
              </Button>
            </div>
          </div>
          <div className="min-h-0 flex-1 p-2 sm:p-4">
            <iframe src={src} title={active.originalName} className="h-full w-full rounded-xl border border-line bg-white" />
          </div>
        </div>
      ) : null}
    </section>
  );
}
