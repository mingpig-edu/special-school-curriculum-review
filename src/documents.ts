import {
  wordIndex,
  simplifyShapes,
  cropImages,
  alignWord,
} from "./word-layout";
import JSZip from "jszip";
import { getDocument, GlobalWorkerOptions, Util } from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { PDFDocument, PDFHexString, PDFName } from "pdf-lib";
GlobalWorkerOptions.workerSrc = worker;
const vendor = new URL("/vendor/", location.href).href;
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const CT = "http://schemas.openxmlformats.org/package/2006/content-types";
const bodyFile = "word/document.xml",
  comments = "word/comments.xml";
export const compact = (s: string) => s.replace(/\s+/gu, "");
const xml = (s: string) => {
  if (!s || /<!DOCTYPE/i.test(s)) throw Error("不支援此 Word 結構。");
  const x = new DOMParser().parseFromString(s, "application/xml");
  if (x.querySelector("parsererror")) throw Error("文件的 XML 無法讀取。");
  return x;
};
const nodes = (p: Document | Element, n: string) =>
  Array.from(p.getElementsByTagNameNS(W, n));
function paras(d: Document) {
  return nodes(d, "p").filter(
    (n) => !n.parentElement?.closest("txbxContent") && n.closest("body"),
  );
}
const paraText = (p: Element) =>
  nodes(p, "t")
    .map((x) => x.textContent)
    .join("");
async function unzip(source: Blob) {
  const z = await JSZip.loadAsync(source);
  if (!z.file(bodyFile) || z.file("word/vbaProject.bin"))
    throw Error("只支援未加密的標準 DOCX。");
  let bytes = 0;
  z.forEach((n, f: any) => {
    bytes += f._data?.uncompressedSize || 0;
  });
  if (bytes > 160e6) throw Error("解壓後的 Word 文件超出 160 MB。");
  for (const f of z.file(/\.rels$/)) {
    const rels = xml(await f.async("text"));
    for (const e of Array.from(rels.documentElement.children)) {
      if (
        e.getAttribute("TargetMode") === "External" &&
        !e.getAttribute("Type")?.endsWith("/hyperlink")
      )
        throw Error("請先嵌入外部圖片或連結物件。");
      if (e.getAttribute("Type")?.endsWith("/digital-signature/origin"))
        throw Error("請使用未簽署的副本。");
    }
  }
  return z;
}
function blob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((yes, no) =>
    c.toBlob(
      (b) => (b ? yes(b) : no(Error("無法產生頁面影像，請分拆文件。"))),
      "image/png",
    ),
  );
}
function wordLines(el: HTMLElement, origin: DOMRect, para: number | undefined) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node: Node, line: any;
  const lines: any[] = [],
    range = document.createRange();
  while ((node = walker.nextNode())) {
    if (node.parentElement.closest("p") !== el) continue;
    for (let i = 0; i < node.textContent.length; i++) {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const b = [
        r.left - origin.left,
        r.top - origin.top,
        r.right - origin.left,
        r.bottom - origin.top,
      ];
      if (!line || b[1] > line.box[3] - 2 || b[3] < line.box[1] + 2) {
        line = { t: "", box: [...b], chars: [], para };
        lines.push(line);
      }
      line.chars.push(b);
      line.t += node.textContent[i];
      line.box = union([line.box, b]);
    }
  }
  return lines.filter((l) => compact(l.t));
}
export function union(boxes: number[][]) {
  return [0, 1, 2, 3].map((i) =>
    (i < 2 ? Math.min : Math.max)(...boxes.map((b) => b[i])),
  );
}
async function wordImport(file: File, preview?: File) {
  const z = await unzip(file),
    d = xml(await z.file(bodyFile).async("string"));
  const pp = paras(d),
    { texts, objects } = wordIndex(pp);
  const finish = (pages: any[], failed = 0) => {
    const stats = alignWord(pages, texts, objects, !!preview);
    return {
      paras: texts,
      pages,
      objects,
      layout: { ...stats, failed, boxes: objects.length },
    };
  };
  if (!texts.length) throw Error("找不到可用的 Word 正文，請另存 PDF。");
  if (preview) return finish((await pdfImport(preview)).pages);
  let rendered: Blob = file;
  if (simplifyShapes(d, pp)) {
    z.file(bodyFile, new XMLSerializer().serializeToString(d));
    rendered = await z.generateAsync({ type: "blob" });
  }
  const { renderAsync } = await import("docx-preview");
  const html2canvas = (await import("html2canvas")).default;
  const host = document.createElement("div");
  host.style.cssText =
    "position:absolute;left:-20000px;top:0;width:1200px;background:white;color:black;font-size:11pt";
  document.body.append(host);
  try {
    await renderAsync(rendered, host, host, {
      className: "qword",
      ignoreLastRenderedPageBreak: false,
      renderAltChunks: false,
      renderComments: false,
      ignoreFonts: true,
      useBase64URL: true,
    });
    for (const a of host.querySelectorAll("a")) a.removeAttribute("href");
    await Promise.all(
      [...host.querySelectorAll("img")].map((img) =>
        img.decode().catch(() => {}),
      ),
    );
    const failed = await cropImages(host);
    await document.fonts.ready;
    const list = [...host.querySelectorAll<HTMLElement>("section.qword")];
    if (!list.length) throw Error("無法顯示 Word 頁面，請另存 PDF。");
    const positions = new Map<string, number[]>();
    texts.forEach((t, i) => {
      const key = compact(t);
      positions.set(key, [...(positions.get(key) || []), i]);
    });
    const seen = new Map(),
      counts = new Map();
    for (const el of host.querySelectorAll("section.qword article p")) {
      const key = compact(el.textContent);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const pages = [];
    for (const section of list) {
      section.style.color = "#000";
      section.style.boxShadow = "none";
      const r = section.getBoundingClientRect(),
        w = Math.ceil(r.width),
        height = Math.ceil(r.height);
      if (w < 50 || w > 4000 || height < 20 || height > 160000)
        throw Error("無法預覽此紙張大小，請使用 PDF。");
      const all = [...section.querySelectorAll<HTMLElement>("p")].flatMap(
        (el) => {
          const key = compact(el.textContent),
            hits = positions.get(key) || [];
          let idx;
          if (el.closest("article") && hits.length === counts.get(key)) {
            idx = hits[seen.get(key) || 0];
            seen.set(key, (seen.get(key) || 0) + 1);
          }
          return wordLines(el, r, idx);
        },
      );
      const max = Math.round(
        parseFloat(getComputedStyle(section).minHeight) || w * 1.414,
      );
      for (let top = 0; top < height;) {
        if (pages.length >= 120) throw Error("每份教材最多 120 頁。");
        let bottom = Math.min(height, top + Math.max(480, max));
        if (height - bottom < 24) bottom = height;
        const crossing = all.find(
          (l) => l.box[1] < bottom && l.box[3] > bottom && l.box[1] > top + 100,
        );
        if (crossing && bottom !== height) bottom = Math.floor(crossing.box[1]);
        const h = bottom - top;
        const lines = all.filter(
          (l) =>
            (l.box[1] + l.box[3]) / 2 >= top &&
            (l.box[1] + l.box[3]) / 2 < bottom,
        );
        const translate = ([x, y, X, Y]) => [x, y - top, X, Y - top];
        const c = await html2canvas(section, {
          logging: false,
          scale: Math.min(1.65, 1900 / w, 3000 / h),
          x: 0,
          y: top,
          width: w,
          height: h,
          backgroundColor: "#fff",
          imageTimeout: 5000,
        });
        pages.push({
          w,
          h,
          lines: lines.map((l) => ({
            ...l,
            box: translate(l.box),
            chars: l.chars.map(translate),
          })),
          image: await blob(c),
          ocr: false,
        });
        c.width = 1;
        top = bottom;
      }
    }
    return finish(pages, failed);
  } finally {
    host.remove();
  }
}
async function makeOCR() {
  const T = await import("tesseract.js");
  return T.createWorker(["chi_tra", "eng"], 1, {
    workerPath: vendor + "worker.min.js",
    workerBlobURL: false,
    corePath: vendor + "tesseract-core-lstm.wasm.js",
    langPath: vendor.slice(0, -1),
    gzip: false,
    cacheMethod: "none",
  });
}
async function pdfImport(file: File) {
  const pdf = await getDocument({
    data: await file.arrayBuffer(),
    useSystemFonts: true,
    cMapUrl: vendor + "cmaps/",
    cMapPacked: true,
    standardFontDataUrl: vendor + "standard_fonts/",
    wasmUrl: vendor + "wasm/",
    isEvalSupported: false,
  } as any).promise;
  let ocr: any;
  try {
    if (pdf.numPages > 120) throw Error("每份教材最多 120 頁。");
    if ((await pdf.getPermissions()) !== null)
      throw Error("請使用沒有權限限制的 PDF 副本。");
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const v = page.getViewport({
        scale: Math.min(2.4, 2400 / Math.max(base.width, base.height)),
      });
      const c = document.createElement("canvas");
      c.width = Math.ceil(v.width);
      c.height = Math.ceil(v.height);
      await page.render({ canvas: c, viewport: v }).promise;
      const lines: any[] = [];
      const add = (t: string, box: number[], vertical = false) => {
        if (!compact(t) || box[2] <= box[0] || box[3] <= box[1]) return;
        lines.push({ t, box, vertical, chars: [] });
      };
      const items = await page.getTextContent();
      for (const item of items.items as any[]) {
        if (!item.str?.trim()) continue;
        const [a, b, cx, d, x, y] = Util.transform(v.transform, item.transform);
        const size = Math.hypot(cx, d) || 12,
          advance = item.width * v.scale * page.userUnit;
        const ux = a / (Math.hypot(a, b) || 1),
          uy = b / (Math.hypot(a, b) || 1);
        const ascent = items.styles[item.fontName]?.ascent || 0.86;
        const corners = [0, advance].flatMap((u) =>
          [-size * ascent, size * (1 - ascent)].map((j) => {
            const X = x + ux * u - uy * j,
              Y = y + uy * u + ux * j;
            return [X, Y, X, Y];
          }),
        );
        const box = union(corners);
        const prev = lines.at(-1);
        if (
          prev &&
          !prev.vertical &&
          ux > 0.96 &&
          Math.abs(box[3] - prev.box[3]) < size * 0.2 &&
          box[0] - prev.box[2] < size * 0.65 &&
          box[0] >= prev.box[2] - 2
        ) {
          prev.t += item.str;
          prev.box = union([prev.box, box]);
        } else add(item.str, box, ux < 0.96);
      }
      const scan = lines.reduce((s, l) => s + l.t.length, 0) < 6;
      if (scan) {
        try {
          ocr ??= await makeOCR();
          const result = await ocr.recognize(c, {}, { blocks: true });
          const blocks = result.data.blocks || [];
          if (blocks.length) lines.length = 0;
          for (const b of blocks)
            for (const para of b.paragraphs)
              for (const line of para.lines) {
                const { x0, y0, x1, y1 } = line.bbox;
                add(line.text.trim(), [x0, y0, x1, y1]);
              }
        } catch (e) {
          console.warn("OCR unavailable", e);
        }
      }
      pages.push({
        w: c.width,
        h: c.height,
        transform: v.transform,
        ocr: scan,
        lines,
        image: await blob(c),
      });
      c.width = 1;
      page.cleanup();
    }
    return { pages, paras: [] };
  } finally {
    ocr?.terminate();
    await pdf.destroy();
  }
}
export async function digest(bytes: ArrayBuffer) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
}
export async function processFile(file: File, preview?: File) {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (
    !["pdf", "docx"].includes(ext) ||
    !file.size ||
    file.size > 30 * 1024 ** 2
  )
    throw Error("請選取 30 MB 內的 DOCX 或 PDF。");
  if (
    preview &&
    (ext !== "docx" ||
      !/\.pdf$/i.test(preview.name) ||
      !preview.size ||
      preview.size > 30 * 1024 ** 2)
  )
    throw Error("請配對一份 DOCX 及一份 30 MB 以內的 PDF。");
  const details = await (ext === "docx"
    ? wordImport(file, preview)
    : pdfImport(file));
  const meta = {
    id: crypto.randomUUID(),
    name: file.name,
    paired: preview
      ? {
          name: preview.name,
          digest: await digest(await preview.arrayBuffer()),
        }
      : undefined,
    ext,
    digest: await digest(await file.arrayBuffer()),
    ocr: details.pages.some((p) => p.ocr),
    blank: details.pages.some((p) => !p.lines.length),
    count: details.pages.length,
  };
  return { ...meta, ...details, source: file, created: Date.now() };
}
function noteText(n) {
  const c = n.citation;
  return (
    "【" +
    n.severity +
    "｜" +
    n.category +
    "】\n" +
    n.text +
    (c
      ? "\n依據：" + c.name + " 第 " + (c.page + 1) + " 頁「" + c.quote + "」"
      : "")
  );
}
function wordAnchor(p: Element, q: string) {
  // Only split plain text runs. Other inline objects remain byte-for-byte in their original runs.
  const all = () =>
    Array.from(p.children).filter(
      (n) =>
        !["pPr", "commentRangeStart", "commentRangeEnd"].includes(
          n.localName,
        ) && !nodes(n, "commentReference").length,
    );
  const full = all().map(paraText).join("");
  const start = full.indexOf(q),
    end = start + q.length;
  if (!q || start < 0 || start !== full.lastIndexOf(q)) return all();
  let at = 0;
  for (const r of all()) {
    const text = paraText(r);
    if (
      r.localName === "r" &&
      nodes(r, "t").length === 1 &&
      [...r.children].every((ch) => ["rPr", "t"].includes(ch.localName))
    ) {
      const cuts = [
        0,
        ...[start - at, end - at].filter((v) => v > 0 && v < text.length),
        text.length,
      ];
      if (cuts.length > 2) {
        for (let i = 1; i < cuts.length; i++) {
          const part = r.cloneNode(true) as Element,
            t = nodes(part, "t")[0];
          t.setAttributeNS(
            "http://www.w3.org/XML/1998/namespace",
            "xml:space",
            "preserve",
          );
          t.textContent = text.slice(cuts[i - 1], cuts[i]);
          p.insertBefore(part, r);
        }
        r.remove();
      }
    }
    at += text.length;
  }
  at = 0;
  return all().filter((r) => {
    const pos = at;
    at += paraText(r).length;
    return pos < end && at > start;
  });
}
async function wordExport(f, notes, author) {
  const z = await unzip(f.source);
  const part = async (name: string, empty = "") =>
    xml((await z.file(name)?.async("string")) || empty);
  const doc = await part(bodyFile),
    pp = paras(doc);
  const index = f.layout ? wordIndex(pp) : null;
  const relname = "word/_rels/document.xml.rels";
  const rel = await part(relname, '<Relationships xmlns="' + REL + '"/>');
  const types = await part("[Content_Types].xml");
  const target = [...rel.documentElement.children].find(
    (el) => el.getAttribute("Type") === R + "/comments",
  );
  if (
    target &&
    !["comments.xml", "/word/comments.xml"].includes(
      target.getAttribute("Target"),
    )
  )
    throw Error("非標準 Word 批註路徑，請另存副本。");
  if (!target) {
    const link = rel.createElementNS(REL, "Relationship");
    link.setAttribute("Type", R + "/comments");
    link.setAttribute("Id", "r" + crypto.randomUUID());
    link.setAttribute("Target", "comments.xml");
    rel.documentElement.append(link);
  }
  if (
    ![...types.documentElement.children].some(
      (el) => el.getAttribute("PartName") === "/" + comments,
    )
  ) {
    const el = types.createElementNS(CT, "Override");
    el.setAttribute("PartName", "/" + comments);
    el.setAttribute(
      "ContentType",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml",
    );
    types.documentElement.append(el);
  }
  const cs = await part(comments, '<w:comments xmlns:w="' + W + '"/>');
  let id = Math.max(
    -1,
    ...nodes(cs, "comment").map((n) => Number(n.getAttributeNS(W, "id")) || 0),
  );
  for (const n of notes) {
    const entry = index?.entries[n.para];
    const p = index ? entry?.p : pp[n.para];
    if (!p || (index ? index.texts[n.para] : paraText(p)) !== f.paras[n.para])
      throw Error("段落不符，請重新定位。");
    id++;
    const el = (d: Document, key: string, tag = false) => {
      const e = d.createElementNS(W, "w:" + key);
      if (tag) e.setAttributeNS(W, "w:id", String(id));
      return e;
    };
    const rr = entry?.run
      ? [entry.run]
      : wordAnchor(p, n.region ? "" : n.quote);
    if (!rr.length) throw Error("無法附註空段落，請改選文字或圖片段落。");
    const begin = el(doc, "commentRangeStart", true),
      end = el(doc, "commentRangeEnd", true);
    rr[0].before(begin);
    rr.at(-1).after(end);
    const ref = el(doc, "r");
    ref.append(el(doc, "commentReference", true));
    end.after(ref);
    const comment = el(cs, "comment", true);
    comment.setAttributeNS(W, "w:author", author);
    comment.setAttributeNS(W, "w:date", new Date().toISOString());
    const label = entry?.run
      ? "文字方塊「" + f.paras[n.para].slice(0, 120) + "」\n"
      : "";
    for (const line of (label + noteText(n)).split("\n")) {
      const p = el(cs, "p"),
        r = el(cs, "r"),
        t = el(cs, "t");
      t.textContent = line;
      r.append(t);
      p.append(r);
      comment.append(p);
    }
    cs.documentElement.append(comment);
  }
  for (const [path, d] of Object.entries({
    [comments]: cs,
    [bodyFile]: doc,
    "[Content_Types].xml": types,
    [relname]: rel,
  })) {
    z.file(path, new XMLSerializer().serializeToString(d));
  }
  return z.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}
async function pdfExport(f, notes, author) {
  const bytes = await f.source.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  if (
    doc.catalog.has(PDFName.of("Perms")) ||
    doc
      .getForm()
      .getFields()
      .some((x) => x.constructor.name === "PDFSignature")
  )
    throw Error("請使用未簽署的 PDF。");
  const ctx = doc.context;
  for (const n of notes) {
    const p = doc.getPage(n.page),
      page = f.pages[n.page];
    const [x, y, X, Y] = n.box;
    const corners = [
      [x, y],
      [X, y],
      [x, Y],
      [X, Y],
    ].map((pt) => {
      Util.applyInverseTransform(pt, page.transform);
      return pt;
    });
    const [a, b, u, v] = union(corners.map((pt) => [...pt, ...pt]));
    const w = u - a,
      h = v - b;
    if (!(w > 0 && h > 0)) throw Error("請重新定位 PDF 註解。");
    const state = ctx.obj({ Type: "ExtGState", ca: 0.35, BM: "Multiply" });
    const commands = n.region
      ? "0.18 0.42 0.95 RG 1.2 w 0 0 " + w + " " + h + " re S"
      : "/GS gs 1 0.82 0.12 rg 0 0 " + w + " " + h + " re f";
    const ap = ctx.register(
      ctx.flateStream(commands, {
        Type: "XObject",
        Subtype: "Form",
        BBox: [0, 0, w, h],
        Resources: { ExtGState: { GS: state } },
      }),
    );
    const annot = ctx.obj({
      Type: "Annot",
      Subtype: n.region ? "Square" : "Highlight",
      Rect: [a, b, u, v],
      C: n.region ? [0.18, 0.42, 0.95] : [1, 0.82, 0.12],
      F: 4,
      P: p.ref,
      AP: { N: ap },
      T: PDFHexString.fromText(author),
      Contents: PDFHexString.fromText(noteText(n)),
      NM: PDFHexString.fromText(n.id),
    });
    if (!n.region) annot.set(PDFName.of("QuadPoints"), ctx.obj(corners.flat()));
    p.node.addAnnot(ctx.register(annot));
  }
  return new Blob(
    [(await doc.save({ updateFieldAppearances: false })) as BlobPart],
    { type: "application/pdf" },
  );
}
export async function annotate(f, notes, author: string): Promise<Blob> {
  if (!notes.length) return f.source;
  return f.ext === "pdf"
    ? pdfExport(f, notes, author)
    : wordExport(f, notes, author);
}
