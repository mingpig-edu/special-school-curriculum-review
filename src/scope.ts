export const pad = (n: number) => String(n).padStart(2, "0");
export function keyOf(i: number) {
  return i < 26 ? String.fromCharCode(65 + i) : "F" + (i + 1);
}
export const pageId = (key: string, p: number) => key + "-P" + pad(p + 1);
export function fileKeys(f, i: number): string[] {
  return Array.from({ length: f.count }, (_, p) => pageId(keyOf(i), p));
}
export function allKeys(c): string[] {
  return c.files.flatMap(fileKeys);
}

// Older jobs always scheduled the entire set. Keep that invariant for restored backups.
export function covered(c, record = c): Set<string> {
  return new Set<string>(record?.scope ?? allKeys(c));
}
export function completedPages(c): Set<string> {
  const scope = covered(c);
  return new Set<string>(
    (c.batches || [])
      .filter((b) => b.done)
      .flatMap((b) => b.pages)
      .filter((k) => scope.has(k)),
  );
}
export function finished(c) {
  const scope = covered(c),
    valid = new Set(allKeys(c));
  if (
    !scope.size ||
    !c.batches?.length ||
    !c.batches.every((b) => b.done && b.pages.length && b.job === c.job)
  )
    return false;
  const pages = c.batches.flatMap((b) => b.pages);
  return (
    pages.length === scope.size &&
    new Set(pages).size === scope.size &&
    pages.every((k) => valid.has(k) && scope.has(k))
  );
}
export function pageAllowed(c, file: string, p: number, scope = covered(c)) {
  const i = c.files.findIndex((f) => f.id === file);
  return i >= 0 && Number.isInteger(p) && scope.has(pageId(keyOf(i), p));
}
export function scopeNotes(c) {
  const scope = covered(c);
  return c.notes.filter((n) => pageAllowed(c, n.file, n.page, scope));
}
export function ranges(nums: number[]) {
  const groups: string[] = [];
  for (let i = 0; i < nums.length; i++) {
    const start = nums[i];
    while (i + 1 < nums.length && nums[i + 1] === nums[i] + 1) i++;
    groups.push(start === nums[i] ? String(start) : start + "-" + nums[i]);
  }
  return groups.join(", ");
}
export function fileRange(f, i: number, scope: Set<string>, outside = false) {
  return ranges(
    fileKeys(f, i).flatMap((k, p) => (scope.has(k) !== outside ? [p + 1] : [])),
  );
}
export function parseRange(raw: string, count: number) {
  const text = raw
    .normalize("NFKC")
    .trim()
    .replace(/[–—−至~]/g, "-")
    .replace(/\s*-\s*/g, "-")
    .replace(/[、，;；]/g, ",");
  if (!text) return [];
  const nums = new Set<number>();
  for (const part of text.split(/\s*,\s*|\s+/)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!m) throw Error("請輸入頁碼，例如 1-3, 5, 8。");
    const lo = Number(m[1]),
      hi = Number(m[2] ?? m[1]);
    if (lo < 1 || hi > count || lo > hi)
      throw Error("請按順序輸入 1 至 " + count + " 之間的頁碼。");
    for (let n = lo; n <= hi; n++) nums.add(n);
  }
  return [...nums].sort((a, b) => a - b);
}
export function selectedPages(c, inputs: string[]) {
  const targets: string[] = [],
    errors: string[] = [];
  c.files.forEach((f, i) => {
    try {
      targets.push(
        ...parseRange(inputs[i], f.count).map((n) => pageId(keyOf(i), n - 1)),
      );
    } catch (e) {
      errors[i] = e.message;
    }
  });
  return { targets, errors };
}
export function wordParaAllowed(
  doc,
  para: number,
  page: number,
  scope: Set<string>,
  idx: number,
) {
  // A paragraph may span pages. Preserve manual resolution for paragraphs with no detected text.
  const found = doc.pages.flatMap((p, i) =>
    p.lines.some((l) => l.para === para) ? [i] : [],
  );
  if (doc.paired)
    return (
      scope.has(pageId(keyOf(idx), page)) &&
      (!found.length || found.includes(page))
    );
  return (
    !found.length ||
    found.includes(page) ||
    found.some((p) => scope.has(pageId(keyOf(idx), p)))
  );
}
