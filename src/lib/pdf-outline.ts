export type TopicSection = {
  id: string;
  title: string;
  done: boolean;
};

export type ParsedPdfMeta = {
  number: number | null;
  title: string;
  sections: string[];
  plainText: string;
  pageCount: number;
};

/** Достаёт номер и аккуратное название темы из имени файла вроде `01_Смутное_время.pdf` */
export function parseFilenameMeta(filename: string): { number: number | null; title: string } {
  const base = filename.replace(/\.pdf$/i, "").trim();
  const match = base.match(/^(\d{1,3})[\s._-]+(.+)$/);
  const number = match ? Number(match[1]) : null;
  const raw = (match ? match[2] : base).replace(/_+/g, " ").replace(/\s+/g, " ").trim();
  return {
    number: Number.isFinite(number) ? number : null,
    title: raw || base || "Без названия",
  };
}

function cleanLine(line: string) {
  return line
    .replace(/\u00a0/g, " ")
    .replace(/(\d)\s*([–—-])\s+(\d)/g, "$1$2$3")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanSectionTitle(raw: string) {
  return raw
    .replace(/\s*→\s*$/u, "")
    .replace(/\s*\([^)]*кликабельн[^)]*\)\s*/giu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Ищет заголовок темы на первой странице конспекта; если не уверен — возвращает fallback из имени файла */
export function extractTitleFromFirstPage(page1: string, fallback: string): string {
  const lines = page1
    .split(/\r?\n/)
    .map(cleanLine)
    .filter(Boolean);

  for (let i = 0; i < Math.min(lines.length, 8); i++) {
    const line = lines[i];
    // Номер страницы вроде "1 / 7"
    if (/^\d+\s*\/\s*\d+$/.test(line)) continue;
    // Надзаголовок вроде "Математический анализ · Тема 1 из 5"
    if (line.includes("·")) continue;
    if (/^(содержание|§|\d+\.)/i.test(line)) break;
    if (line.length < 4 || line.length > 140) continue;

    // Если заголовок перенесён на вторую строку (короткое продолжение без знаков препинания)
    const next = lines[i + 1];
    if (
      next &&
      next.length <= 45 &&
      !/[.,:;·§]/.test(next) &&
      !/^(содержание|определение|теорема|§)/i.test(next) &&
      /^[а-яёa-z0-9(]/u.test(next)
    ) {
      return `${line} ${next}`.replace(/\s+/g, " ").trim();
    }
    return line;
  }

  return fallback;
}

/** Извлекает список разделов (§ 1..., Приложение...) из распознанных страниц PDF */
export function extractSectionsFromPages(pages: string[]): string[] {
  type Candidate = { order: number; title: string; fromBody: boolean };
  const byNum = new Map<number, Candidate>();
  let appendix: { title: string; fromBody: boolean } | null = null;
  let orderCounter = 0;

  for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
    const lines = pages[pageIdx].split(/\r?\n/).map(cleanLine).filter(Boolean);
    let inToc = false;
    for (const line of lines) {
      if (pageIdx === 0 && /^содержание/i.test(line)) {
        inToc = true;
        continue;
      }

      // Строка с параграфами §
      if (line.includes("§")) {
        const parts = line
          .split(/(?=§\s*\d+\.?)/g)
          .map((p) => p.trim())
          .filter((p) => /^§\s*\d+/.test(p));

        // Повторное появление § 1 на 1-й странице означает выход из «Содержания» в основной текст
        const hasFirstSection = parts.some((p) => /^§\s*1(?:\.|\s)/.test(p));
        if (inToc && hasFirstSection && byNum.has(1)) {
          inToc = false;
        }

        const fromBody = !inToc && parts.length === 1 && /^§\s*\d+/.test(line);

        for (const part of parts) {
          const m = part.match(/^§\s*(\d+)\.?\s+(.+)$/);
          if (!m) continue;
          const num = Number(m[1]);
          const body = cleanSectionTitle(m[2]);
          if (!body || body.length < 2 || body.length > 160) continue;
          // Отсеиваем обрывки формул или ссылки внутри текста вида "§ 2 см. ниже"
          if (/^[a-zа-яё]/u.test(body)) continue;

          const formatted = `§ ${num}. ${body}`;
          const prev = byNum.get(num);
          if (!prev) {
            byNum.set(num, { order: orderCounter++, title: formatted, fromBody });
          } else if (fromBody && !prev.fromBody) {
            byNum.set(num, { order: prev.order, title: formatted, fromBody: true });
          } else if (fromBody === prev.fromBody && formatted.length > prev.title.length) {
            byNum.set(num, { order: prev.order, title: formatted, fromBody });
          }
        }
        continue;
      }

      // Приложение в конце или в оглавлении
      const appMatch = line.match(/^Приложение(?:\s*[:.]\s*|\s+)(.+)$/i);
      if (appMatch) {
        const body = cleanSectionTitle(appMatch[1]);
        if (body.length >= 3 && body.length <= 120) {
          const formatted = `Приложение: ${body}`;
          const fromBody = !inToc && !line.includes("→");
          if (!appendix || (fromBody && !appendix.fromBody)) {
            appendix = { title: formatted, fromBody };
          }
        }
        if (inToc) inToc = false;
      }
    }
  }

  if (byNum.size > 0) {
    const sorted = Array.from(byNum.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, v]) => v.title);
    if (appendix) sorted.push(appendix.title);
    return sorted;
  }

  // Fallback для произвольных PDF без знака § (Глава / Раздел / Тема / нумерованные заголовки)
  const fallback: string[] = [];
  const seen = new Set<string>();
  for (const page of pages) {
    const lines = page.split(/\r?\n/).map(cleanLine).filter(Boolean);
    for (const line of lines) {
      if (line.length < 5 || line.length > 110) continue;
      if (/[.!?]$/.test(line) && !/^(Глава|Раздел|Тема)\s+\d+/i.test(line)) continue;
      const matched =
        /^(?:Глава|Раздел|Тема|Часть|Модуль|Лекция)\s+\d+(?:[.:)]\s*|\s+).+$/i.test(line) ||
        /^\d{1,2}\.\s+[А-ЯЁA-Z].{3,90}$/.test(line);
      if (!matched) continue;
      const normalized = cleanSectionTitle(line);
      const key = normalized.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      fallback.push(normalized);
      if (fallback.length >= 25) return fallback;
    }
  }

  return fallback;
}

/** Собирает метаданные и чистый текст PDF из массива текстов по страницам */
export function extractPdfOutline(pages: string[], filename: string): ParsedPdfMeta {
  const fileMeta = parseFilenameMeta(filename);
  const cleanPages = pages.map((p) => p.replace(/\u0000/g, "").trim()).filter(Boolean);
  const title = cleanPages.length ? extractTitleFromFirstPage(cleanPages[0], fileMeta.title) : fileMeta.title;
  const sections = extractSectionsFromPages(cleanPages);
  const plainText = cleanPages.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();

  return {
    number: fileMeta.number,
    title,
    sections,
    plainText,
    pageCount: pages.length,
  };
}

/** Безопасно парсит JSON-поле `sections` из Prisma */
export function parseSectionsJson(raw: unknown): TopicSection[] {
  if (!Array.isArray(raw)) return [];
  const out: TopicSection[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const title = typeof rec.title === "string" ? rec.title.trim() : "";
    if (!title) continue;
    const id = typeof rec.id === "string" && rec.id.trim() ? rec.id.trim() : `sec-${i + 1}`;
    out.push({ id, title: title.slice(0, 240), done: Boolean(rec.done) });
  }
  return out;
}

function sectionMatchKey(title: string): string {
  const sec = title.match(/^§\s*(\d+)\b/);
  if (sec) return `sec:${sec[1]}`;
  if (/^приложение\b/i.test(title)) return "appendix";
  return `txt:${title.toLowerCase().replace(/[^a-zа-яё0-9]+/giu, " ").trim()}`;
}

/**
 * Обновляет список разделов при перепарсинге/замене PDF, сохраняя прогресс (`done`)
 * для совпавших разделов и пользовательские пункты (`custom-*`).
 */
export function mergeSections(existing: TopicSection[], incomingTitles: string[]): TopicSection[] {
  const byKey = new Map<string, TopicSection>();
  const byNorm = new Map<string, TopicSection>();
  for (const item of existing) {
    byKey.set(sectionMatchKey(item.title), item);
    byNorm.set(item.title.toLowerCase().replace(/[^a-zа-яё0-9]+/giu, " ").trim(), item);
  }

  const usedIds = new Set<string>();
  const merged: TopicSection[] = incomingTitles.map((rawTitle, index) => {
    const title = rawTitle.trim().slice(0, 240);
    const key = sectionMatchKey(title);
    const norm = title.toLowerCase().replace(/[^a-zа-яё0-9]+/giu, " ").trim();
    const matched = byNorm.get(norm) ?? byKey.get(key);
    const id = matched && !usedIds.has(matched.id) ? matched.id : `s-${index + 1}-${key.replace(/[^a-z0-9]/g, "")}`;
    usedIds.add(id);
    return {
      id,
      title,
      done: matched ? matched.done : false,
    };
  });

  // Пользовательские пункты (добавленные вручную) бережно сохраняем в конце
  for (const item of existing) {
    if (item.id.startsWith("custom-") && !usedIds.has(item.id)) {
      merged.push(item);
      usedIds.add(item.id);
    }
  }

  return merged;
}

/** Превращает массив названий разделов в начальный чеклист */
export function createSectionsFromTitles(titles: string[]): TopicSection[] {
  return mergeSections([], titles);
}
