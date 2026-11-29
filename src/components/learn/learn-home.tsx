"use client";

import { useState } from "react";
import Link from "next/link";
import { Archive, ArrowLeft, ArrowRight, BookOpen, Compass, FileUp, Link2, Play, Plus, RefreshCw, Sparkles } from "lucide-react";
import { LECTURE_STATUSES, labelOf, lectureStatusTone } from "@/lib/constants";
import { plural, untilText } from "@/lib/subject-view";
import { cn, daysUntil, formatDate, formatRelative } from "@/lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Modal } from "../ui/modal";
import { EmptyState } from "../ui/empty";
import { PageHeader } from "../ui/page";
import { TrackForm } from "./track-form";
import { PdfTopicImporter, type CourseOption } from "./pdf-topic-importer";

export type LearnCourseCard = {
  id: string;
  name: string;
  emoji: string;
  color: string;
  description: string | null;
  selfStudy: boolean;
  examDate: string | null;
  linkedSubject: { id: string; name: string; emoji: string } | null;
  progress: {
    total: number;
    learned: number;
    inProgress: number;
    review: number;
    notStarted: number;
    percent: number;
    sectionsDone: number;
    sectionsTotal: number;
  };
  nextTopic: { id: string; number: number | null; title: string; status: string } | null;
  questionsTotal: number;
  questionsLearned: number;
  interactives: number;
  unlinkedPdfs: number;
  lastAt: string;
};

type NextPickView = {
  courseId: string;
  courseName: string;
  courseEmoji: string;
  courseColor: string;
  topicId: string;
  topicNumber: number | null;
  topicTitle: string;
  topicStatus: string;
  sectionsDone: number;
  sectionsTotal: number;
  reason: string;
  pace: string | null;
  daysLeft: number | null;
};

type Recent = {
  id: string;
  title: string;
  number: number | null;
  status: string;
  updatedAt: string;
  subject: { id: string; name: string; emoji: string; color: string };
};

export function LearnHome({
  courses,
  totals,
  nextPick,
  recent,
  subjects,
  importerCourses,
  archived,
  archivedCount,
}: {
  courses: LearnCourseCard[];
  totals: { topics: number; learned: number; sectionsDone: number; sectionsTotal: number; dueQuestions: number };
  nextPick: NextPickView | null;
  recent: Recent[];
  subjects: { id: string; name: string; emoji: string }[];
  importerCourses: CourseOption[];
  archived: boolean;
  archivedCount: number;
}) {
  const [addingTrack, setAddingTrack] = useState(false);
  const [importingPdf, setImportingPdf] = useState(false);
  const [showOtherUni, setShowOtherUni] = useState(false);

  const uniCourses = courses.filter((c) => !c.selfStudy);
  const activeUni = uniCourses.filter((c) => c.progress.total > 0 || c.examDate !== null || c.unlinkedPdfs > 0);
  const idleUni = uniCourses.filter((c) => c.progress.total === 0 && c.examDate === null && c.unlinkedPdfs === 0);
  const tracks = courses.filter((c) => c.selfStudy);

  return (
    <div>
      <PageHeader
        title={archived ? "Архив направлений" : "Изучаю"}
        description={archived ? undefined : "Конспекты из PDF, план тем и прогресс к сессии"}
        back={archived ? { href: "/learn", label: "Изучаю" } : undefined}
        actions={
          archived ? null : (
            <>
              {archivedCount ? (
                <Link href="/learn?archived=1" className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-muted transition-colors hover:bg-subtle hover:text-fg">
                  <Archive className="h-4 w-4" /> Архив {archivedCount}
                </Link>
              ) : null}
              {importerCourses.length ? (
                <Button variant="secondary" onClick={() => setImportingPdf(true)}>
                  <FileUp className="h-4 w-4" /> Загрузить PDF
                </Button>
              ) : null}
              <Button onClick={() => setAddingTrack(true)}>
                <Plus className="h-4 w-4" /> Направление
              </Button>
            </>
          )
        }
      />

      {/* Hero: С чего начать сейчас */}
      {!archived && nextPick ? (
        <section className="card relative mb-6 overflow-hidden p-5 sm:p-6">
          <span className="absolute inset-x-0 top-0 h-1" style={{ background: nextPick.courseColor }} />
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-0.5 font-semibold text-accent">
                  <Sparkles className="h-3 w-3" /> С чего начать сейчас
                </span>
                <span className="text-muted">{nextPick.reason}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
                <span>
                  {nextPick.courseEmoji} {nextPick.courseName}
                </span>
                {nextPick.pace ? <span>· {nextPick.pace}</span> : null}
              </div>
              <h2 className="heading text-xl leading-snug sm:text-2xl">
                {nextPick.topicNumber !== null ? `Тема ${nextPick.topicNumber}. ` : ""}
                {nextPick.topicTitle}
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                <Badge tone={lectureStatusTone(nextPick.topicStatus)} dot>
                  {labelOf(LECTURE_STATUSES, nextPick.topicStatus)}
                </Badge>
                {nextPick.sectionsTotal > 0 ? (
                  <span>
                    Разделов пройдено: {nextPick.sectionsDone} из {nextPick.sectionsTotal}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/lectures/${nextPick.topicId}`} className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-fg transition-colors hover:bg-accent/90">
                <Play className="h-4 w-4" /> Ботать тему
              </Link>
              {totals.dueQuestions > 0 ? (
                <Link href="/review" className="inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium transition-colors hover:bg-subtle">
                  <RefreshCw className="h-4 w-4 text-accent" /> Повторить ({totals.dueQuestions})
                </Link>
              ) : null}
            </div>
          </div>

          {totals.topics > 0 ? (
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-line pt-3 text-xs text-muted">
              <span>
                Изучено тем: <strong className="text-fg">{totals.learned}</strong> из {totals.topics}
              </span>
              {totals.sectionsTotal > 0 ? (
                <span>
                  Разделов §: <strong className="text-fg">{totals.sectionsDone}</strong> из {totals.sectionsTotal}
                </span>
              ) : null}
              {totals.dueQuestions > 0 ? (
                <span>
                  Карточек к повторению: <strong className="text-accent">{totals.dueQuestions}</strong>
                </span>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Недавно открытые темы */}
      {!archived && recent.length > 0 ? (
        <section className="mb-7">
          <h2 className="mb-3 text-sm font-semibold text-muted">Недавно в работе</h2>
          <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
            {recent.slice(0, 3).map((r) => (
              <Link key={r.id} href={`/lectures/${r.id}`} className="card card-hover relative w-64 shrink-0 snap-start overflow-hidden p-4 pl-5 sm:w-auto">
                <span className="absolute inset-y-0 left-0 w-1" style={{ background: r.subject.color }} />
                <div className="flex items-center justify-between gap-2 text-xs text-muted">
                  <span className="truncate">
                    {r.subject.emoji} {r.subject.name}
                  </span>
                  <Badge tone={lectureStatusTone(r.status)}>{labelOf(LECTURE_STATUSES, r.status)}</Badge>
                </div>
                <div className="mt-1.5 line-clamp-2 text-sm font-medium leading-snug">
                  {r.number !== null ? `${r.number}. ` : ""}
                  {r.title}
                </div>
                <div className="mt-2 text-xs text-muted">{formatRelative(r.updatedAt)}</div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* Предметы и сессия */}
      {!archived && activeUni.length > 0 ? (
        <section className="mb-8">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-muted">Предметы и сессия</h2>
            {idleUni.length > 0 ? (
              <button type="button" onClick={() => setShowOtherUni((v) => !v)} className="text-xs font-medium text-accent hover:underline">
                {showOtherUni ? "Скрыть остальные" : `Остальные предметы (${idleUni.length})`}
              </button>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[...activeUni, ...(showOtherUni ? idleUni : [])].map((c) => (
              <CourseCard key={c.id} course={c} />
            ))}
          </div>
        </section>
      ) : null}

      {/* Свободные направления (или архив) */}
      {archived ? (
        tracks.length === 0 ? (
          <EmptyState
            icon={Archive}
            title="Архив пуст"
            action={
              <Link href="/learn" className="inline-flex items-center gap-1 text-sm text-accent">
                <ArrowLeft className="h-4 w-4" /> Назад
              </Link>
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tracks.map((c) => (
              <CourseCard key={c.id} course={c} />
            ))}
          </div>
        )
      ) : (
        <section>
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-muted">Свободные направления</h2>
            {activeUni.length === 0 && idleUni.length > 0 ? (
              <button type="button" onClick={() => setShowOtherUni((v) => !v)} className="text-xs font-medium text-accent hover:underline">
                {showOtherUni ? "Скрыть предметы" : `Показать предметы (${idleUni.length})`}
              </button>
            ) : null}
          </div>
          {tracks.length === 0 && activeUni.length === 0 ? (
            <EmptyState
              icon={Compass}
              title="Пока нет тем для изучения"
              hint="Загрузи PDF-конспекты в любой предмет или создай отдельное направление — сайт разобьёт их на разделы и покажет, с чего начать."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {importerCourses.length ? (
                    <Button variant="secondary" onClick={() => setImportingPdf(true)}>
                      <FileUp className="h-4 w-4" /> Загрузить PDF
                    </Button>
                  ) : null}
                  <Button onClick={() => setAddingTrack(true)}>
                    <Plus className="h-4 w-4" /> Направление
                  </Button>
                </div>
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tracks.map((c) => (
                <CourseCard key={c.id} course={c} />
              ))}
            </div>
          )}
          {activeUni.length === 0 && showOtherUni && idleUni.length > 0 ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {idleUni.map((c) => (
                <CourseCard key={c.id} course={c} />
              ))}
            </div>
          ) : null}
        </section>
      )}

      <Modal open={addingTrack} onClose={() => setAddingTrack(false)} title="Новое направление" description="Курс, доп. тема или подборка конспектов для изучения">
        <TrackForm subjects={subjects} onDone={() => setAddingTrack(false)} />
      </Modal>

      <Modal open={importingPdf} onClose={() => setImportingPdf(false)} title="Импорт конспектов из PDF" description="Файлы разберутся на темы и разделы §. При повторной загрузке отмеченный прогресс сохранится." className="sm:max-w-xl">
        <PdfTopicImporter courses={importerCourses} onDone={() => setImportingPdf(false)} />
      </Modal>
    </div>
  );
}

function CourseCard({ course }: { course: LearnCourseCard }) {
  const { progress } = course;
  const days = course.examDate ? daysUntil(course.examDate) : null;
  const total = progress.total;

  return (
    <Link href={`/learn/${course.id}`} className="card card-hover group flex flex-col p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-xl transition-transform duration-200 group-hover:scale-105" style={{ background: `${course.color}1a` }}>
          {course.emoji}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{course.name}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
            {total > 0 ? (
              <span>
                {progress.learned}/{total} {plural(total, "тема", "темы", "тем")}
              </span>
            ) : (
              <span>тем пока нет</span>
            )}
            {progress.sectionsTotal > 0 ? (
              <span>
                · {progress.sectionsDone}/{progress.sectionsTotal} §
              </span>
            ) : null}
            {course.questionsTotal > 0 ? (
              <span>
                · {course.questionsLearned}/{course.questionsTotal} вопр.
              </span>
            ) : null}
          </span>
        </span>
      </div>

      {/* Сегментированная полоса прогресса по темам */}
      {total > 0 ? (
        <div className="mt-3 space-y-1.5">
          <div className="flex h-1.5 overflow-hidden rounded-full bg-subtle">
            <span className="bg-success transition-[width] duration-500" style={{ width: `${(progress.learned / total) * 100}%` }} />
            <span className="bg-accent transition-[width] duration-500" style={{ width: `${(progress.inProgress / total) * 100}%` }} />
            <span className="bg-warning transition-[width] duration-500" style={{ width: `${(progress.review / total) * 100}%` }} />
          </div>
          {course.nextTopic ? (
            <div className="flex items-center gap-1 text-xs text-muted">
              <ArrowRight className="h-3 w-3 shrink-0 text-accent" />
              <span className="truncate">
                Дальше: {course.nextTopic.number !== null ? `${course.nextTopic.number}. ` : ""}
                {course.nextTopic.title}
              </span>
            </div>
          ) : (
            <div className="text-xs font-medium text-success">Все темы пройдены</div>
          )}
        </div>
      ) : course.unlinkedPdfs > 0 ? (
        <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-accent">
          <BookOpen className="h-3.5 w-3.5" /> Есть {course.unlinkedPdfs} PDF — можно разбить на темы
        </div>
      ) : course.description ? (
        <p className="mt-3 line-clamp-2 text-xs text-muted">{course.description}</p>
      ) : null}

      <div className="mt-auto flex items-center gap-2 pt-3 text-xs text-muted">
        {course.examDate && days !== null && days >= 0 ? (
          <span className={cn("font-medium", days <= 14 ? "text-urgent" : "text-muted")}>
            экзамен {formatDate(course.examDate, "d MMM")} · {untilText(days)}
          </span>
        ) : course.linkedSubject ? (
          <span className="inline-flex min-w-0 items-center gap-1 truncate">
            <Link2 className="h-3 w-3 shrink-0" /> {course.linkedSubject.emoji} {course.linkedSubject.name}
          </span>
        ) : null}
        <span className="ml-auto shrink-0">{formatRelative(course.lastAt)}</span>
      </div>
    </Link>
  );
}
