import fs from "node:fs";
import path from "node:path";

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!m) continue;
    const key = m[1];
    if (process.env[key] !== undefined) continue;
    process.env[key] = m[2].replace(/^["']|["']$/g, "");
  }
}

loadEnvFile(path.join(process.cwd(), ".env"));
loadEnvFile(path.join(process.cwd(), ".env.local"));

const FOLDER_TO_SUBJECT: Record<string, string> = {
  "История": "История России",
  "Физика": "Общая физика",
  "Линейная_алгебра_и_аналитическая_геометрия": "Линейная алгебра и аналитическая геометрия",
  "Математический_анализ": "Математический анализ",
  "Правовые_основы_инженерного_дела": "Правовые основы инженерной деятельности",
};

function normalizeTitle(title: string) {
  return title.toLowerCase().replace(/[^a-zа-яё0-9]+/giu, " ").trim();
}

async function main() {
  const rootDir = process.argv[2] || "d:\\Files\\Institute\\Session\\Конспекты";
  const email = process.argv[3] || "4alm@mail.com";

  const [{ PrismaClient }, { extractPdfFromBytes }, { createSectionsFromTitles, mergeSections, parseSectionsJson }, { saveUpload }] =
    await Promise.all([
      import("@prisma/client"),
      import("../src/lib/pdf"),
      import("../src/lib/pdf-outline"),
      import("../src/lib/files"),
    ]);

  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true } });
    if (!user) throw new Error(`Пользователь ${email} не найден`);

    const subjects = await prisma.subject.findMany({
      where: { userId: user.id, selfStudy: false },
      select: { id: true, name: true },
    });
    const subjectByName = new Map(subjects.map((s) => [s.name, s]));

    let totalTopics = 0;
    let totalCreated = 0;
    let totalUpdated = 0;
    let totalAttachedReused = 0;
    let totalAttachedNew = 0;

    for (const [folderName, subjectName] of Object.entries(FOLDER_TO_SUBJECT)) {
      const folderPath = path.join(rootDir, folderName);
      if (!fs.existsSync(folderPath)) {
        console.warn(`Пропуск: папка не найдена -> ${folderPath}`);
        continue;
      }
      const subject = subjectByName.get(subjectName);
      if (!subject) {
        console.warn(`Пропуск: предмет не найден в БД -> ${subjectName}`);
        continue;
      }

      const files = fs
        .readdirSync(folderPath)
        .filter((f) => /^\d+_.*\.pdf$/i.test(f))
        .sort((a, b) => a.localeCompare(b, "ru"));

      console.log(`\n=== ${subjectName} (${files.length} PDF) ===`);

      for (const fileName of files) {
        totalTopics++;
        const fullPath = path.join(folderPath, fileName);
        const buf = fs.readFileSync(fullPath);
        const parsed = await extractPdfFromBytes(buf, fileName);

        const existingLectures = await prisma.lecture.findMany({
          where: { userId: user.id, subjectId: subject.id },
          select: { id: true, number: true, title: true, sections: true },
        });

        const matched = existingLectures.find(
          (l) =>
            (parsed.number !== null && l.number === parsed.number) ||
            normalizeTitle(l.title) === normalizeTitle(parsed.title),
        );

        let lectureId: string;
        if (matched) {
          const merged = mergeSections(parseSectionsJson(matched.sections), parsed.sections);
          await prisma.lecture.update({
            where: { id: matched.id },
            data: {
              title: parsed.title,
              sortOrder: parsed.number ?? 0,
              sections: merged,
            },
          });
          lectureId = matched.id;
          totalUpdated++;
        } else {
          const initialSections = createSectionsFromTitles(parsed.sections);
          const created = await prisma.lecture.create({
            data: {
              userId: user.id,
              subjectId: subject.id,
              number: parsed.number,
              sortOrder: parsed.number ?? 0,
              title: parsed.title,
              status: "NOT_STARTED",
              sections: initialSections,
            },
            select: { id: true },
          });
          lectureId = created.id;
          totalCreated++;
        }

        const existingAtt = await prisma.attachment.findFirst({
          where: { userId: user.id, subjectId: subject.id, originalName: fileName },
          select: { id: true, lectureId: true, storagePath: true },
        });

        let attMode = "REUSED";
        if (existingAtt) {
          if (existingAtt.lectureId !== lectureId) {
            await prisma.attachment.update({ where: { id: existingAtt.id }, data: { lectureId } });
          }
          attMode = existingAtt.storagePath.startsWith("http") ? "BLOB_REUSED" : "LOCAL_REUSED";
          totalAttachedReused++;
        } else {
          const saved = await saveUpload(new File([buf], fileName, { type: "application/pdf" }));
          await prisma.attachment.create({
            data: {
              ...saved,
              userId: user.id,
              subjectId: subject.id,
              lectureId,
            },
          });
          attMode = saved.storagePath.startsWith("http") ? "BLOB_NEW" : "LOCAL_NEW";
          totalAttachedNew++;
        }

        console.log(
          `  #${parsed.number ?? "-"} ${parsed.title} | стр:${parsed.pageCount} | текст:${parsed.plainText.length} симв. | разд:${parsed.sections.length} | ${attMode}`,
        );
        for (const s of parsed.sections) {
          console.log(`     - ${s}`);
        }
      }
    }

    console.log("\n=== ИТОГО ===");
    console.log({ totalTopics, totalCreated, totalUpdated, totalAttachedReused, totalAttachedNew });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
