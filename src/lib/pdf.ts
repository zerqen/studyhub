import { extractText } from "unpdf";
import { extractPdfOutline, type ParsedPdfMeta } from "./pdf-outline";

/** Читает PDF из байтов и извлекает номер, заголовок, разделы и чистый текст по страницам */
export async function extractPdfFromBytes(bytes: ArrayBuffer | Uint8Array, filename: string): Promise<ParsedPdfMeta> {
  const data = bytes instanceof Uint8Array ? new Uint8Array(bytes) : new Uint8Array(bytes);
  const res = await extractText(data, { mergePages: false });
  const pages = Array.isArray(res.text) ? res.text : [String(res.text ?? "")];
  return extractPdfOutline(pages, filename);
}
