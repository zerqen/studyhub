"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  FileText,
  FileUp,
  HelpCircle,
  Link2,
  ListChecks,
  MonitorPlay,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { archiveTrack, deleteTrack } from "@/actions/learn";
import { reorderLectures, setLectureStatus, updateLectureSections } from "@/actions/lectures";
import { LECTURE_STATUSES, NEXT_LECTURE_STATUS, labelOf, lectureStatusTone, type LectureStatus } from "@/lib/constants";
import type { TopicSection } from "@/lib/pdf-outline";
import { courseProgress, pickNextTopic, topicPaceText } from "@/lib/study-plan";
import { plural, untilText } from "@/lib/subject-view";
import { cn, daysUntil, formatDate, formatRelative } from "@/lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { ConfirmDialog, Modal } from "../ui/modal";
import { EmptyState } from "../ui/empty";
import { Markdown } from "../ui/markdown";
import { useToast } from "../ui/toast";
import { LectureForm } from "../lectures/lecture-form";
import { StudyMode, type StudyQuestion } from "../study/study-mode";
import { InteractiveCards, type InteractiveCard } from "../interactive/interactive-cards";
import { TrackForm } from "./track-form";
import { PdfTopicImporter, type UnlinkedPdf } from "./pdf-topic-importer";

type Track = {
  id: string;
  name: string;
  emoji: string;
  color: string;
  description: string | null;
  archived: boolean;
  selfStudy: boolean;
  examDate: string | null;
  linkedSubjectId: string | null;
  linkedSubject: { id: string; name: string; emoji: string } | null;
};

export type CourseTopicItem = {
  id: string;
  number: number | null;
  sortOrder: number;
  title: string;
  status: string;
  sections: TopicSection[];
  words: number;
  questionsTotal: number;
  questionsLearned: number;
  interactives: number;
  files: number;
  pdfs: number;
  studiedAt: string | null;
  updatedAt: string;
};

const FILTERS = [
  ["all", "Все"],
  ["NOT_STARTED", "Не начато"],
  ["IN_PROGRESS", "Изучаю"],
  ["REVIEW", "Повторить"],
  ["LEARNED", "Изучено"],
] as const;

type Filter = (typeof FILTERS)[number][0];

export function TrackView({
  track,
  topics: initialTopics,
  unlinkedPdfs,
  interactives,
  questions,
  subjects,
}: {
  track: Track;
  topics: CourseTopicItem[];
  unlinkedPdfs: UnlinkedPdf[];
  interactives: InteractiveCard[];
  questions: StudyQuestion[];
  subjects: { id: string; name: string; emoji: string }[];
}) {
  const [topics, setTopics] = useState(initialTopics);
  const [filter, setFilter] = useState<Filter>("all");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [open, setOpen] = useState<null | "topic" | "edit" | "import" | "import-existing">(null);
  const [menu, setMenu] = useState(false);
  const [del, setDel] = useState(false);
  const [training, setTraining] = useState(false);
  const router = useRouter();
  const toast = useToast();

  // Синхронизируем локальный стейт при router.refresh()
  const [lastInitial, setLastInitial] = useState(initialTopics);
  if (initialTopics !== lastInitial) {
    setLastInitial(initialTopics);
    setTopics(initialTopics);
  }

  const progress = useMemo(() => courseProgress(topics), [topics]);
  const daysLeft = track.examDate ? daysUntil(track.examDate) : null;
  const remaining = topics.filter((t) => t.status !== "LEARNED").length;
  const pace = topicPaceText(remaining, daysLeft);

  const recommended = useMemo(
    () =>
      pickNextTopic([
        {
          id: track.id,
          name: track.name,
          emoji: track.emoji,
          color: track.color,
          selfStudy: track.selfStudy,
          examDate: track.examDate,
          topics,
        },
      ]),
    [track, topics],
  );

  const visibleTopics = useMemo(
    () => (filter === "all" ? topics : topics.filter((t) => t.status === filter)),
    [topics, filter],
  );

  async function toggleArchive() {
    setMenu(false);
    const r = await archiveTrack(track.id, !track.archived);
    if (!r.ok) return toast.push(r.error, "err");
    toast.push(track.archived ? "Направление вернулось" : "Направление в архиве");
    router.refresh();
  }

  async function cycleStatus(topic: CourseTopicItem) {
    const current = (topic.status || "NOT_STARTED") as LectureStatus;
    const next = NEXT_LECTURE_STATUS[current] ?? "IN_PROGRESS";
    setTopics((prev) => prev.map((t) => (t.id === topic.id ? { ...t, status: next } : t)));
    const r = await setLectureStatus(topic.id, next);
    if (!r.ok) {
      setTopics((prev) => prev.map((t) => (t.id === topic.id ? { ...t, status: current } : t)));
      toast.push(r.error, "err");
      return;
    }
    router.refresh();
  }

  async function toggleSection(topic: CourseTopicItem, secId: string) {
    const nextSections = topic.sections.map((s) => (s.id === secId ? { ...s, done: !s.done } : s));
    const prevTopic = topic;
    setTopics((prev) => prev.map((t) => (t.id === topic.id ? { ...t, sections: nextSections } : t)));

    const r = await updateLectureSections(topic.id, nextSections);
    if (!r.ok) {
      setTopics((prev) => prev.map((t) => (t.id === topic.id ? prevTopic : t)));
      toast.push(r.error, "err");
      return;
    }
    if (r.data) {
      setTopics((prev) => prev.map((t) => (t.id === topic.id ? { ...t, status: r.data!.status, sections: r.data!.sections } : t)));
    }
    router.refresh();
  }

  async function moveTopic(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= topics.length) return;
    const next = [...topics];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setTopics(next);
    const r = await reorderLectures(track.id, next.map((t) => t.id));
    if (!r.ok) {
      setTopics(topics);
      toast.push(r.error, "err");
      return;
    }
    router.refresh();
  }

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link href="/learn" className="inline-flex items-center text-sm text-muted transition-colors hover:text-fg">
          ← Изучаю
        </Link>
        {!track.selfStudy ? (
          <Link href={`/subjects/${track.id}`} className="inline-flex items-center gap-1 text-sm text-accent hover:underline">
            Билеты, задачи и экзамен <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        ) : null}
      </div>

      {/* Шапка курса и сводка прогресса */}
      <div className="card relative mb-6 overflow-hidden p-5">
        <span className="absolute inset-x-0 top-0 h-1" style={{ background: track.color }} />
        <div className="flex flex-wrap items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-2xl" style={{ background: `${track.color}1a` }}>
            {track.emoji}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="heading text-2xl leading-tight sm:text-[28px]">{track.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              {track.examDate && daysLeft !== null ? (
                <span className={cn("font-medium", daysLeft <= 14 && daysLeft >= 0 ? "text-urgent" : "text-muted")}>
                  Экзамен {formatDate(track.examDate, "d MMMM")} · {untilText(daysLeft)}
                </span>
              ) : null}
              {track.linkedSubject ? (
                <Link href={`/subjects/${track.linkedSubject.id}?tab=lectures`} className="inline-flex items-center gap-1 hover:text-accent">
                  <Link2 className="h-3 w-3" /> {track.linkedSubject.emoji} {track.linkedSubject.name}
                </Link>
              ) : null}
            </div>
            {track.description ? (
              <div className="mt-2 text-sm text-muted">
                <Markdown>{track.description}</Markdown>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {recommended ? (
              <Link
                href={`/lectures/${recommended.topic.id}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-sm font-medium text-accent-fg transition-colors hover:bg-accent/90"
              >
                <Play className="h-3.5 w-3.5" />
                {recommended.topic.status === "IN_PROGRESS" ? "Продолжить" : "Начать"}
                {recommended.topic.number !== null ? ` тему ${recommended.topic.number}` : ""}
              </Link>
            ) : null}
            <Button variant="secondary" size="sm" onClick={() => setOpen("import")}>
              <FileUp className="h-3.5 w-3.5" /> Загрузить PDF
            </Button>
            {track.selfStudy ? (
              <div className="relative">
                <Button variant="ghost" size="icon" onClick={() => setMenu((m) => !m)} aria-label="Ещё">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
                {menu ? (
                  <>
                    <button className="fixed inset-0 z-30 cursor-default" onClick={() => setMenu(false)} aria-hidden tabIndex={-1} />
                    <div className="absolute right-0 top-10 z-40 w-48 animate-pop-in rounded-xl border border-line bg-surface p-1 shadow-pop">
                      <MenuItem onClick={() => { setMenu(false); setOpen("edit"); }} icon={Pencil}>Изменить</MenuItem>
                      <MenuItem onClick={() => void toggleArchive()} icon={track.archived ? ArchiveRestore : Archive}>
                        {track.archived ? "Из архива" : "В архив"}
                      </MenuItem>
                      <MenuItem onClick={() => { setMenu(false); setDel(true); }} icon={Trash2} danger>Удалить</MenuItem>
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {/* Полоса прогресса по темам */}
        <div className="mt-4 space-y-2 border-t border-line pt-4">
          {progress.total > 0 ? (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span>
                  <strong className="font-semibold">Изучено {progress.learned}</strong>{" "}
                  <span className="text-muted">
                    из {progress.total} {plural(progress.total, "темы", "тем", "тем")}
                    {progress.sectionsTotal > 0 ? ` · ${progress.sectionsDone}/${progress.sectionsTotal} §` : ""}
                  </span>
                </span>
                {pace ? <span className="text-xs text-muted">{pace}</span> : null}
              </div>
              <div className="flex h-2 overflow-hidden rounded-full bg-subtle">
                <span className="bg-success transition-[width] duration-500" style={{ width: `${(progress.learned / progress.total) * 100}%` }} />
                <span className="bg-accent transition-[width] duration-500" style={{ width: `${(progress.inProgress / progress.total) * 100}%` }} />
                <span className="bg-warning transition-[width] duration-500" style={{ width: `${(progress.review / progress.total) * 100}%` }} />
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm bg-success" /> изучено {progress.learned}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm bg-accent" /> изучаю {progress.inProgress}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm bg-warning" /> повторить {progress.review}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm border border-line bg-subtle" /> не начато {progress.notStarted}
                </span>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">Тем пока нет — загрузи PDF-конспекты или добавь первую тему вручную.</p>
          )}
        </div>
      </div>

      {/* Баннер непривязанных PDF */}
      {unlinkedPdfs.length > 0 ? (
        <div className="card mb-5 flex flex-wrap items-center justify-between gap-3 border-accent/30 bg-accent-soft/40 px-4 py-3">
          <div className="text-sm">
            <span className="font-medium">В предмете есть {unlinkedPdfs.length} PDF без привязки к темам.</span>{" "}
            <span className="text-muted">Можно в один клик разобрать их на темы и разделы §.</span>
          </div>
          <Button size="sm" onClick={() => setOpen("import-existing")}>
            Превратить в темы
          </Button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18.5rem]">
        <section className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {FILTERS.map(([id, label]) => {
                const count = id === "all" ? topics.length : topics.filter((t) => t.status === id).length;
                if (id !== "all" && count === 0) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFilter(id)}
                    className={cn(
                      "h-8 rounded-full border px-3 text-xs font-medium transition-colors",
                      filter === id ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-muted hover:text-fg",
                    )}
                  >
                    {label} <span className="opacity-70">{count}</span>
                  </button>
                );
              })}
            </div>
            <Button size="sm" variant="secondary" onClick={() => setOpen("topic")}>
              <Plus className="h-3.5 w-3.5" /> Тема
            </Button>
          </div>

          {topics.length === 0 ? (
            <EmptyState
              title="Тем пока нет"
              hint="Загрузи PDF-файлы лекций — они автоматически разобьются на разделы §, и по каждой теме можно будет отмечать прогресс и делать карточки."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button onClick={() => setOpen("import")}>
                    <FileUp className="h-4 w-4" /> Загрузить PDF
                  </Button>
                  <Button variant="secondary" onClick={() => setOpen("topic")}>
                    <Plus className="h-4 w-4" /> Добавить вручную
                  </Button>
                </div>
              }
            />
          ) : visibleTopics.length === 0 ? (
            <div className="card p-6 text-center text-sm text-muted">В этом фильтре тем нет.</div>
          ) : (
            <ol className="card divide-y divide-line overflow-hidden">
              {visibleTopics.map((t, idx) => {
                const secDone = t.sections.filter((s) => s.done).length;
                const secTotal = t.sections.length;
                const isOpen = expanded.has(t.id);
                const isNext = recommended?.topic.id === t.id;

                return (
                  <li key={t.id} className={cn(isNext && "bg-accent-soft/20")}>
                    <div className="flex items-start gap-3 px-4 py-3.5">
                      <span
                        className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sm font-semibold tabular-nums"
                        style={{ background: `${track.color}1a`, color: track.color }}
                      >
                        {t.number ?? "·"}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={`/lectures/${t.id}`} className="min-w-0 flex-1 text-sm font-medium leading-snug hover:text-accent">
                            {t.title}
                          </Link>
                          {isNext ? (
                            <span className="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent-fg">
                              дальше
                            </span>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => void cycleStatus(t)}
                            title="Нажми, чтобы сменить статус"
                            className="shrink-0 transition-transform active:scale-95"
                          >
                            <Badge tone={lectureStatusTone(t.status)} dot>
                              {labelOf(LECTURE_STATUSES, t.status)}
                            </Badge>
                          </button>
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                          {secTotal > 0 ? (
                            <button
                              type="button"
                              onClick={() => toggleExpand(t.id)}
                              className="inline-flex items-center gap-1 font-medium text-fg/80 hover:text-accent"
                            >
                              <ListChecks className="h-3.5 w-3.5" />
                              {secDone}/{secTotal} разд.
                              {isOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                            </button>
                          ) : null}
                          {t.pdfs > 0 ? (
                            <span className="inline-flex items-center gap-1">
                              <FileText className="h-3 w-3" /> PDF
                            </span>
                          ) : t.files > 0 ? (
                            <span className="inline-flex items-center gap-1">
                              <Paperclip className="h-3 w-3" /> {t.files}
                            </span>
                          ) : null}
                          {t.words > 0 ? <span>конспект</span> : null}
                          {t.questionsTotal > 0 ? (
                            <span className="inline-flex items-center gap-1">
                              <HelpCircle className="h-3 w-3" /> {t.questionsLearned}/{t.questionsTotal} вопр.
                            </span>
                          ) : null}
                          {t.interactives > 0 ? (
                            <span className="inline-flex items-center gap-1">
                              <MonitorPlay className="h-3 w-3" /> {t.interactives}
                            </span>
                          ) : null}
                          <span className="ml-auto">{formatRelative(t.studiedAt ?? t.updatedAt)}</span>
                        </div>

                        {secTotal > 0 ? (
                          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-subtle">
                            <div
                              className="h-full rounded-full transition-[width] duration-300"
                              style={{
                                width: `${Math.round((secDone / secTotal) * 100)}%`,
                                background: t.status === "LEARNED" ? "rgb(var(--success))" : track.color,
                              }}
                            />
                          </div>
                        ) : null}

                        {isOpen && secTotal > 0 ? (
                          <ul className="mt-2.5 space-y-1 border-t border-line/70 pt-2">
                            {t.sections.map((sec) => (
                              <li key={sec.id}>
                                <label className="flex cursor-pointer items-start gap-2 rounded-lg px-1.5 py-1 text-xs hover:bg-subtle/70">
                                  <input
                                    type="checkbox"
                                    className="mt-0.5"
                                    checked={sec.done}
                                    onChange={() => void toggleSection(t, sec.id)}
                                  />
                                  <span className={cn("leading-snug", sec.done && "text-muted line-through")}>{sec.title}</span>
                                </label>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
                        {filter === "all" && topics.length > 1 ? (
                          <>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => void moveTopic(idx, -1)}
                              aria-label="Поднять выше"
                              className="rounded-lg p-1 text-muted hover:bg-subtle hover:text-fg disabled:opacity-25"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === topics.length - 1}
                              onClick={() => void moveTopic(idx, 1)}
                              aria-label="Опустить ниже"
                              className="rounded-lg p-1 text-muted hover:bg-subtle hover:text-fg disabled:opacity-25"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : null}
                        <Link href={`/lectures/${t.id}`} className="rounded-lg p-1 text-muted hover:bg-subtle hover:text-fg" aria-label="Открыть тему">
                          <ArrowUpRight className="h-4 w-4" />
                        </Link>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <aside className="space-y-4">
          <section className="card p-4">
            <h2 className="text-sm font-semibold">Самопроверка</h2>
            <p className="mt-1 text-sm text-muted">
              {questions.length
                ? `${questions.length} ${plural(questions.length, "вопрос", "вопроса", "вопросов")} в курсе. Они же приходят в общее повторение.`
                : "Открой любую тему с PDF и нажми «Сделать вопросы из PDF» — карточки сразу появятся здесь и в повторении."}
            </p>
            {questions.length ? (
              <Button className="mt-3 w-full" variant={training ? "secondary" : "primary"} onClick={() => setTraining((v) => !v)}>
                {training ? <X className="h-4 w-4" /> : <Play className="h-4 w-4" />} {training ? "Закрыть" : "Прогнать вопросы"}
              </Button>
            ) : null}
          </section>

          <section className="card p-4 text-xs leading-relaxed text-muted">
            <div className="mb-1 text-sm font-semibold text-fg">Как ботать эффективно</div>
            <p>1. Открой тему по кнопке «Начать / Продолжить» и читай PDF прямо на странице.</p>
            <p className="mt-1">2. Отмечай разделы § галочками — статус темы и общий прогресс обновляются сами.</p>
            <p className="mt-1">3. После прочтения нарежь 5–10 карточек из PDF для интервального повторения.</p>
          </section>
        </aside>
      </div>

      {training ? (
        <div className="mt-6">
          <StudyMode questions={questions} color={track.color} />
        </div>
      ) : null}

      {interactives.length ? (
        <section className="mt-8">
          <h2 className="mb-3 text-sm font-semibold text-muted">
            Интерактивы <span className="font-normal">{interactives.length}</span>
          </h2>
          <InteractiveCards items={interactives} />
        </section>
      ) : null}

      <Modal open={open === "topic"} onClose={() => setOpen(null)} title="Новая тема">
        <LectureForm subjectId={track.id} topic onDone={() => setOpen(null)} />
      </Modal>

      <Modal
        open={open === "import" || open === "import-existing"}
        onClose={() => setOpen(null)}
        title="Импорт PDF-конспектов"
        description="PDF разберутся на темы и разделы §, а при обновлении отмеченный прогресс сохранится."
        className="sm:max-w-xl"
      >
        <PdfTopicImporter
          fixedCourseId={track.id}
          unlinkedPdfs={unlinkedPdfs}
          initialTab={open === "import-existing" ? "existing" : "upload"}
          onDone={() => setOpen(null)}
        />
      </Modal>

      {track.selfStudy ? (
        <Modal open={open === "edit"} onClose={() => setOpen(null)} title="Изменить направление">
          <TrackForm
            id={track.id}
            initial={{
              name: track.name,
              emoji: track.emoji,
              color: track.color,
              description: track.description ?? "",
              linkedSubjectId: track.linkedSubjectId ?? "",
            }}
            subjects={subjects}
            onDone={() => setOpen(null)}
          />
        </Modal>
      ) : null}

      {track.selfStudy ? (
        <ConfirmDialog
          open={del}
          onClose={() => setDel(false)}
          title="Удалить направление?"
          text={`«${track.name}» удалится вместе со всеми темами, конспектами и вопросами. Можно вместо этого убрать в архив.`}
          onConfirm={async () => {
            const r = await deleteTrack(track.id);
            if (!r.ok) return toast.push(r.error, "err");
            toast.push("Направление удалено");
            router.push("/learn");
          }}
        />
      ) : null}
    </div>
  );
}

function MenuItem({ onClick, icon: Icon, danger, children }: { onClick: () => void; icon: typeof Pencil; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn("flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-subtle", danger && "text-danger hover:bg-danger/10")}
    >
      <Icon className="h-4 w-4" /> {children}
    </button>
  );
}
