// The preview is disposable. Word comments must always point back to the original XML.
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const mc = "http://schemas.openxmlformats.org/markup-compatibility/2006";
const elements = (e: Element, name: string) =>
  Array.from(e.getElementsByTagNameNS(W, name));
const key = (s: string) => s.normalize("NFKC").replace(/\s/gu, "");
const lexical = (s: string) => key(s).replace(/[^\p{L}\p{N}]/gu, "");
function symbol(e: Element) {
  const font = e.getAttributeNS(W, "font")?.toLowerCase();
  const id = parseInt(e.getAttributeNS(W, "char"), 16) & 255;
  return (
    (font === "wingdings" && { 252: "✓", 251: "✗", 254: "☑", 168: "□" }[id]) ||
    "〔符號待核對〕"
  );
}
// Pick one representation of each drawing. Never double count the legacy VML copy.
function primary(root: Element) {
  const copy = root.ownerDocument.createElementNS(W, "w:container");
  copy.append(root.cloneNode(true));
  for (const a of Array.from(
    copy.getElementsByTagNameNS(mc, "AlternateContent"),
  )) {
    const versions = Array.from(a.children);
    const choice =
      versions.find((v) => elements(v, "txbxContent").length) || versions[0];
    if (choice) a.replaceWith(...Array.from(choice.childNodes));
  }
  for (const e of elements(copy, "del")) e.remove();
  return copy;
}
function readText(root: Element) {
  return Array.from(root.querySelectorAll("t, sym, br, tab, cr"))
    .filter((n) => n.namespaceURI === W)
    .map((n) =>
      n.localName === "t"
        ? n.textContent
        : n.localName === "sym"
          ? symbol(n)
          : " ",
    )
    .join("")
    .trim();
}
export function wordIndex(pp: Element[]) {
  const texts: string[] = [],
    objects: number[] = [],
    entries: { p: Element; run?: Element }[] = [];
  const add = (t: string, p: Element, run?: Element) => {
    if (!t) return;
    if (run) objects.push(texts.length);
    texts.push(t);
    entries.push({ p, run });
  };
  for (const p of pp) {
    const copy = primary(p);
    for (const box of elements(copy, "txbxContent")) box.remove();
    const bodyText = readText(copy);
    add(bodyText, p);
    for (const child of Array.from(p.children)) {
      if (!elements(child, "txbxContent").length) continue;
      const boxes = elements(primary(child), "txbxContent").filter(
        (b) => !b.parentElement.closest("txbxContent"),
      );
      for (const box of boxes) {
        const text = elements(box, "p").map(readText).filter(Boolean).join(" ");
        add(text, p, child);
      }
    }
    if (
      !bodyText &&
      !elements(p, "txbxContent").length &&
      (elements(p, "drawing").length || elements(p, "pict").length)
    ) {
      entries.push({ p });
      texts.push("");
    }
  }
  return { texts, objects, entries };
}

// For approximate preview only, replace unsupported shapes with inline text.
// Never serialize this document into the downloadable Word file.
export function simplifyShapes(d: Document, pp: Element[]) {
  let changed = false;
  const tag = (name: string) => d.createElementNS(W, "w:" + name);
  for (const p of pp) {
    for (const run of Array.from(p.children)) {
      if (!elements(run, "txbxContent").length) continue;
      for (const shape of Array.from(run.children)) {
        if (!elements(shape, "txbxContent").length) continue;
        const boxes = elements(primary(shape), "txbxContent").filter(
          (b) => !b.parentElement.closest("txbxContent"),
        );
        const parts: Element[] = [];
        for (const box of boxes) {
          const s = elements(box, "p").map(readText).filter(Boolean).join(" ");
          if (!s) continue;
          if (parts.length) parts.push(tag("br"));
          const text = tag("t");
          text.textContent = s;
          parts.push(text);
        }
        if (parts.length && run.localName === "r") {
          shape.replaceWith(...parts);
          changed = true;
        }
      }
    }
  }
  for (const sym of Array.from(d.getElementsByTagNameNS(W, "sym"))) {
    const t = tag("t");
    t.textContent = symbol(sym);
    sym.replaceWith(t);
    changed = true;
  }
  return changed;
}

// html2canvas ignores CSS clip-path. Sample the source crop before rendering.
export async function cropImages(root: HTMLElement) {
  let failed = 0;
  for (const img of root.querySelectorAll("img")) {
    const clip = img.style.clipPath;
    if (!clip || !img.naturalWidth) continue;
    const nums = clip.match(/-?[\d.]+%/g)?.map((s) => parseFloat(s) / 100);
    if (nums?.length !== 4) {
      failed++;
      continue;
    }
    const [t, r, b, l] = nums;
    const x = l * img.naturalWidth,
      y = t * img.naturalHeight,
      w = (r - l) * img.naturalWidth,
      h = (b - t) * img.naturalHeight;
    if (!(w > 0 && h > 0)) {
      failed++;
      continue;
    }
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2400 / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    try {
      canvas
        .getContext("2d")
        .drawImage(img, x, y, w, h, 0, 0, canvas.width, canvas.height);
      img.src = canvas.toDataURL();
      img.style.clipPath = "";
      img.style.transform = img.style.transform
        .replace(/scale\([^)]+\)/, "")
        .trim();
      await img.decode();
    } catch {
      failed++;
    }
    canvas.width = 1;
  }
  // A zero-sized floating image can cover a shape flattened into the
  // very same Word paragraph. Reserve a block in that cell for the picture.
  const floated = new Map<HTMLElement, HTMLElement[]>();
  for (const img of root.querySelectorAll("td p img")) {
    const frame = img.parentElement,
      p = img.closest("p");
    if (
      !p?.textContent.trim() ||
      frame?.tagName !== "DIV" ||
      frame.style.width !== "0px" ||
      frame.style.height !== "0px" ||
      frame.style.position !== "relative"
    )
      continue;
    const group = floated.get(p) || [];
    group.push(frame);
    floated.set(p, group);
    frame.style.cssText =
      "display:block;width:100%;height:auto;line-height:normal;margin-bottom:6px";
    (img as HTMLImageElement).style.cssText +=
      ";display:block;margin:0 auto;max-width:100%;object-fit:contain";
  }
  for (const [p, group] of floated) p.prepend(...group);
  return failed;
}

function grams(s: string) {
  const bag = new Map<string, number>();
  for (let i = 0; i < s.length - 2; i++) {
    const g = s.slice(i, i + 3);
    bag.set(g, (bag.get(g) || 0) + 1);
  }
  return bag;
}
function overlap(a: Map<string, number>, b: Map<string, number>) {
  let hits = 0,
    n = 0;
  for (const [s, m] of a) {
    n += m;
    hits += Math.min(m, b.get(s) || 0);
  }
  return n ? hits / n : 0;
}
export function alignWord(
  pages: any[],
  texts: string[],
  objects: number[],
  paired: boolean,
) {
  const keys = texts.map(key);
  const all = pages.map((p) => p.lines.map((l) => key(l.t)).join(""));
  const pdf = lexical(all.join("")),
    word = lexical(texts.join(""));
  let similarity: number;
  if (paired) {
    const a = grams(word),
      b = grams(pdf);
    const shared = Math.min(overlap(a, b), overlap(b, a));
    if (Math.min(pdf.length, word.length) < 8 || shared < 0.55)
      throw Error(
        "兩份文件的文字差異過大或可讀文字太少。請從這份 Word 重新匯出整份 PDF，或改用單檔審核。",
      );
    similarity = Math.round(100 * shared);
  }
  // Short repeated headings and OCR text require explicit confirmation.
  const index = new Map<string, number[]>();
  keys.forEach((s, i) => {
    for (const gram of new Set(grams(s).keys())) {
      const a = index.get(gram) || [];
      a.push(i);
      index.set(gram, a);
    }
  });
  const exact = new Map<string, number[]>();
  keys.forEach((s, i) => {
    if (s) {
      const a = exact.get(s) || [];
      a.push(i);
      exact.set(s, a);
    }
  });
  const combined = all.join("\n");
  for (const page of pages) {
    for (const l of page.lines) {
      const s = key(l.t);
      if (!s) continue;
      const candidates =
        s.length < 3
          ? exact.get(s) || []
          : (index.get(s.slice(0, 3)) || []).filter((i) => keys[i].includes(s));
      const unique =
        candidates.length === 1 &&
        keys[candidates[0]].indexOf(s) === keys[candidates[0]].lastIndexOf(s);
      if (
        unique &&
        !page.ocr &&
        s.length >= 3 &&
        combined.indexOf(s) === combined.lastIndexOf(s)
      )
        l.para = candidates[0];
      else if (paired) delete l.para;
      if (l.para == null && candidates.length) l.candidates = candidates;
    }
  }
  // Neighbouring anchors help rank manual choices. Never auto-accept repeats.
  if (paired)
    for (const page of pages) {
      if (page.ocr) continue;
      const anchors = page.lines.map((l) => l.para);
      for (const [j, l] of page.lines.entries()) {
        if (!l.candidates || key(l.t).length < 3) continue;
        const before = anchors
          .slice(Math.max(0, j - 20), j)
          .reverse()
          .find((i) => i != null);
        const after = anchors.slice(j + 1, j + 21).find((i) => i != null);
        const local = l.candidates.filter(
          (i) =>
            keys[i] === key(l.t) &&
            (i === before + 1 ||
              i === after - 1 ||
              (i > before && i < after && after - before <= 10)),
        );
        if (
          local.length === 1 &&
          page.lines.filter((a) => key(a.t) === key(l.t)).length === 1
        )
          l.suggested = local[0];
      }
    }
  // Only identify missing boxes locally. Never guess a page for omitted Word text.
  const missing = objects.filter((i) => {
    // Count repeated boxes separately. A single visible instance cannot cover all copies.
    const s = keys[i];
    return s && combined.split(s).length - 1 < exact.get(s).length;
  });
  const mapped = pages.reduce(
    (a, p) => a + p.lines.filter((l) => l.para != null).length,
    0,
  );
  const lines = pages.reduce((a, p) => a + p.lines.length, 0);
  const hints: Record<number, number> = {};
  if (paired)
    for (const i of missing) {
      const hits = pages.flatMap((p, j) =>
        p.lines.some((l) => l.para === i && lexical(l.t).length >= 5)
          ? [j + 1]
          : [],
      );
      if (hits.length === 1) hints[i] = hits[0];
    }
  return { similarity, missing, mapped, lines, hints };
}
