import { describe, expect, it } from "vitest";
import {
  createSectionsFromTitles,
  extractPdfOutline,
  extractSectionsFromPages,
  extractTitleFromFirstPage,
  mergeSections,
  parseFilenameMeta,
  parseSectionsJson,
} from "../pdf-outline";

describe("parseFilenameMeta", () => {
  it("достаёт номер и название из имени файла с подчёркиваниями", () => {
    expect(parseFilenameMeta("01_Множества_функции_и_предел_последовательности.pdf")).toEqual({
      number: 1,
      title: "Множества функции и предел последовательности",
    });
  });

  it("работает без числового префикса", () => {
    expect(parseFilenameMeta("Кинематика_АБТ.pdf")).toEqual({
      number: null,
      title: "Кинематика АБТ",
    });
  });
});

describe("extractTitleFromFirstPage", () => {
  it("пропускает счётчик страниц и надзаголовок с точкой", () => {
    const page1 = `1 / 7
Математический анализ · Тема 1 из 5
Множества, функции и предел последовательности
Основные понятия теории множеств.
Содержание`;
    expect(extractTitleFromFirstPage(page1, "Fallback")).toBe("Множества, функции и предел последовательности");
  });

  it("склеивает двухстрочный заголовок", () => {
    const page1 = `Физика · Механика · Тема 01 · Конспект по лекциям (стр. 2–19)
Кинематика поступательного и вращательного
движения
Предмет механики, системы отсчёта.`;
    expect(extractTitleFromFirstPage(page1, "Fallback")).toBe("Кинематика поступательного и вращательного движения");
  });
});

describe("extractSectionsFromPages", () => {
  it("предпочитает полные одноколоночные заголовки из тела документа и добавляет Приложение", () => {
    const pages = [
      `1 / 7
Содержание
§ 1. Множества, числовые множества и кванторы § 2. Функции и отображения
§ 3. Числовые последовательности и предел § 4. Бесконечно малые
§ 5. Критерий Коши и комплексные
последовательности
Приложение: Подробные доказательства и выводы
§ 1. Множества, числовые множества и кванторы`,
      `2 / 7
§ 2. Функции и отображения
§ 3. Числовые последовательности и предел`,
      `4 / 7
§ 4. Бесконечно малые и бесконечно большие последовательности
§ 5. Критерий Коши и комплексные последовательности`,
      `6 / 7
Приложение: Подробные доказательства и выводы`,
    ];

    expect(extractSectionsFromPages(pages)).toEqual([
      "§ 1. Множества, числовые множества и кванторы",
      "§ 2. Функции и отображения",
      "§ 3. Числовые последовательности и предел",
      "§ 4. Бесконечно малые и бесконечно большие последовательности",
      "§ 5. Критерий Коши и комплексные последовательности",
      "Приложение: Подробные доказательства и выводы",
    ]);
  });

  it("предпочитает заголовки из основного текста оглавлению с переносом", () => {
    const pages = [
      `Содержание
§ 1. Классические теоремы
§ 2. Правило Лопиталя раскрытия
неопределённостей
§ 1. Классические теоремы дифференциального исчисления`,
      `§ 2. Правило Лопиталя`,
    ];
    expect(extractSectionsFromPages(pages)).toEqual([
      "§ 1. Классические теоремы дифференциального исчисления",
      "§ 2. Правило Лопиталя",
    ]);
  });

  it("работает на fallback-заголовках без знака §", () => {
    const pages = [
      `1. Основные понятия и определения
Текст раздела...
2. Классификация объектов`,
    ];
    expect(extractSectionsFromPages(pages)).toEqual([
      "1. Основные понятия и определения",
      "2. Классификация объектов",
    ]);
  });
});

describe("extractPdfOutline & mergeSections", () => {
  it("сохраняет прогресс (done) и пользовательские разделы при обновлении PDF", () => {
    const initial = createSectionsFromTitles([
      "§ 1. Введение",
      "§ 2. Основные законы",
      "§ 3. Задачи",
    ]);
    initial[0].done = true;
    initial[2].done = true;
    initial.push({ id: "custom-1", title: "Разобрать задачу 5", done: false });

    const merged = mergeSections(initial, [
      "§ 1. Введение и определения",
      "§ 2. Основные законы",
      "§ 3. Задачи",
      "§ 4. Новая тема",
    ]);

    expect(merged).toEqual([
      { id: initial[0].id, title: "§ 1. Введение и определения", done: true },
      { id: initial[1].id, title: "§ 2. Основные законы", done: false },
      { id: initial[2].id, title: "§ 3. Задачи", done: true },
      expect.objectContaining({ title: "§ 4. Новая тема", done: false }),
      { id: "custom-1", title: "Разобрать задачу 5", done: false },
    ]);
  });

  it("безопасно парсит невалидный JSON разделов", () => {
    expect(parseSectionsJson(null)).toEqual([]);
    expect(parseSectionsJson([{ id: "a", title: "  Раздел 1  ", done: 1 }, { foo: "bar" }])).toEqual([
      { id: "a", title: "Раздел 1", done: true },
    ]);
  });

  it("собирает полную структуру из страниц", () => {
    const meta = extractPdfOutline(
      ["1 / 2\nИстория · Тема 1\nСмутное время\n§ 1. Причины Смуты\nТекст"],
      "01_Смутное_время.pdf",
    );
    expect(meta.number).toBe(1);
    expect(meta.title).toBe("Смутное время");
    expect(meta.sections).toEqual(["§ 1. Причины Смуты"]);
    expect(meta.pageCount).toBe(1);
  });
});
