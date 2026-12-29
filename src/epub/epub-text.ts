import { resolveHref, ZipArchive } from "./epub-zip";

const BLOCKS = new Set([
  "address", "article", "aside", "blockquote", "body", "caption", "dd", "div", "dl", "dt", "figcaption", "figure", "footer",
  "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "main", "ol", "p", "pre", "section", "table", "td", "th", "tr", "ul",
]);
const SILENT = new Set(["audio", "head", "iframe", "math", "nav", "object", "rp", "rt", "script", "style", "svg", "template", "title", "video"]);
const SILENT_PARTS = /\b(noteref|pagebreak|page-list|toc|footnotes?|endnotes?|rearnotes?)\b/;
const PAGES = new Set(["application/xhtml+xml", "text/html", "application/x-dtbook+xml"]);
const LONGEST_BOOK = 50 * 1024 * 1024;
const FONT_OBFUSCATION = new Set(["http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC"]);

export interface BookText { text: string; language: string }

const parse = (text: string, type: DOMParserSupportedType): Document => new DOMParser().parseFromString(text.replace(/^\uFEFF/, ""), type);
const tags = (root: Document | Element, name: string): Element[] => [...root.getElementsByTagNameNS("*", name)];

function xml(text: string): Document {
  const doc = parse(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) throw "cannot-read";
  return doc;
}

function isSilent(el: Element): boolean {
  const role = `${el.getAttribute("epub:type") ?? ""} ${el.getAttribute("role") ?? ""}`;
  return SILENT.has(el.localName.toLowerCase()) || SILENT_PARTS.test(role) || el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true";
}

export function chapterLines(doc: Document): string[] {
  const lines: string[] = [];
  let line = "";
  const end = () => {
    const text = line.replace(/\s+/g, " ").trim();
    if (text) lines.push(text);
    line = "";
  };
  const read = (node: Node) => {
    if (node.nodeType === 3 || node.nodeType === 4) line += node.nodeValue ?? "";
    if (node.nodeType !== 1 || isSilent(node as Element)) return;
    const name = (node as Element).localName.toLowerCase();
    if (name === "br") line += " ";
    const block = BLOCKS.has(name);
    if (block) end();
    node.childNodes.forEach(read);
    if (block) end();
  };
  if (doc.body) read(doc.body);
  end();
  return lines;
}

async function refuseLocked(zip: ZipArchive): Promise<void> {
  if (zip.has("META-INF/rights.xml") || zip.has("META-INF/license.lcpl")) throw "locked-book";
  if (!zip.has("META-INF/encryption.xml")) return;
  const methods = tags(xml(await zip.text("META-INF/encryption.xml")), "EncryptionMethod");
  if (methods.some((method) => !FONT_OBFUSCATION.has(method.getAttribute("Algorithm") ?? ""))) throw "locked-book";
}

async function chapters(zip: ZipArchive): Promise<{ paths: string[]; language: string }> {
  const root = tags(xml(await zip.text("META-INF/container.xml")), "rootfile")[0]?.getAttribute("full-path");
  if (!root) throw "cannot-read";
  const book = xml(await zip.text(root));
  const files = new Map(tags(book, "item")
    .filter((item) => PAGES.has((item.getAttribute("media-type") ?? "").toLowerCase()))
    .map((item) => [item.getAttribute("id") ?? "", resolveHref(root, item.getAttribute("href") ?? "").path]));
  const paths = tags(book, "itemref")
    .filter((ref) => ref.getAttribute("linear") !== "no")
    .map((ref) => files.get(ref.getAttribute("idref") ?? "") ?? "")
    .filter((path) => zip.has(path));
  return { paths: [...new Set(paths)], language: tags(book, "language")[0]?.textContent?.trim().slice(0, 2).toLowerCase() ?? "" };
}

export async function epubText(bytes: Uint8Array, onChapter: (chapter: number, chapters: number) => boolean): Promise<BookText> {
  try {
    const zip = ZipArchive.open(bytes);
    await refuseLocked(zip);
    const { paths, language } = await chapters(zip);
    const lines: string[] = [];
    let length = 0;
    for (const [index, path] of paths.entries()) {
      if (!onChapter(index + 1, paths.length)) break;
      const source = await zip.text(path);
      length += source.length;
      if (length > LONGEST_BOOK) throw "too-large";
      let doc = parse(source, "application/xhtml+xml");
      if (doc.getElementsByTagName("parsererror").length > 0 || !doc.body) doc = parse(source, "text/html");
      for (const line of chapterLines(doc)) lines.push(line);
    }
    return { text: lines.join("\n"), language };
  } catch (error) {
    throw error === "locked-book" || error === "too-large" ? error : "cannot-read";
  }
}
