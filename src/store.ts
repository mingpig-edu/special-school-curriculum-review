import {
  preferences,
  savePreferences,
  validatePreferences,
  clearPreferences,
} from "./preferences";
import {
  finished,
  covered,
  fileRange,
  scopeNotes,
  pageAllowed,
  wordParaAllowed,
} from "./scope";
export { finished } from "./scope";
import { openDB } from "idb";
import JSZip from "jszip";
import { prepare, analyse } from "./protocol";
const stores = ["cases", "refs", "files", "copies", "drafts"];
const open = openDB("CurriculumTeacherGemini", 1, {
  upgrade(db) {
    for (const key of stores) db.createObjectStore(key);
  },
});
const now = () => new Date().toISOString();
export const uid = () => crypto.randomUUID();
export function check(value: any, reason: string) {
  if (!value) throw Error(reason);
}
export const schoolYear = () => {
  const d = new Date(),
    y = d.getFullYear() - (d.getMonth() < 8 ? 1 : 0);
  return y + "/" + String(y + 1).slice(-2);
};
export const fileById = async (id) => (await open).get("files", id);
export const caseById = async (id) => (await open).get("cases", id);
export const draft = async (id, value?: string) => {
  const db = await open;
  return value == null
    ? db.get("drafts", id)
    : value
      ? db.put("drafts", value, id)
      : db.delete("drafts", id);
};
export function download(file: Blob, name: string) {
  check(file instanceof Blob, "找不到文件，請還原備份。");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = name.replace(/[\\/:*?"<>|]/g, "_");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export async function downloadCopy(c, version, f) {
  const v = c.versions[version];
  check(v, "請先定稿。");
  const file = await (await open).get("copies", v.id + "/" + f.id);
  const idx = c.files.findIndex((x) => x.id === f.id);
  const scope = covered(c, v);
  const pages = fileRange(f, idx, scope);
  check(pages, "這份文件不在本版本的審查範圍。");
  const suffix = fileRange(f, idx, scope, true)
    ? pages.length < 48
      ? "_局部審查_第" + pages.replaceAll(", ", "_") + "頁"
      : "_局部審查"
    : "";
  download(
    file,
    f.name.replace(/\.(pdf|docx)$/i, "") +
      suffix +
      "_修訂建議_v" +
      (version + 1) +
      "." +
      f.ext,
  );
}

async function save(c, outputs = []) {
  const tx = (await open).transaction(["cases", "copies"], "readwrite");
  const live = await tx.objectStore("cases").get(c.id);
  check(live?.rev === c.rev, "此記錄已更新，請重新開啟以載入最新版。");
  c.rev = (c.rev || 0) + 1;
  c.updated = now();
  for (const [key, data] of outputs)
    await tx.objectStore("copies").put(data, key);
  await tx.objectStore("cases").put(c, c.id);
  await tx.done;
  return c;
}
async function addFile(f: File, preview?: File) {
  const data = await (await import("./documents")).processFile(f, preview);
  const { pages, paras, source, ...meta } = data;
  await (await open).put("files", data, data.id);
  return meta;
}
async function removeCase(id) {
  const db = await open,
    tx = db.transaction(stores, "readwrite");
  const list = await tx.objectStore("cases").getAll();
  const c = list.find((x) => x.id === id);
  if (!c) return;
  const keep = new Set([
    ...(await tx.objectStore("refs").getAllKeys()),
    ...list
      .filter((x) => x.id !== id)
      .flatMap((x) => [...x.files, ...x.refs].map((f) => f.id)),
  ]);
  for (const f of [...c.files, ...c.refs])
    if (!keep.has(f.id)) tx.objectStore("files").delete(f.id);
  for (const v of c.versions)
    for (const f of c.files) tx.objectStore("copies").delete(v.id + "/" + f.id);
  for (const k of await tx.objectStore("drafts").getAllKeys())
    if (String(k).startsWith(id + "/")) tx.objectStore("drafts").delete(k);
  tx.objectStore("cases").delete(id);
  await tx.done;
}
export async function api(
  path: string,
  body?: any,
  method?: string,
): Promise<any> {
  const db = await open,
    [kind, id, action] = path.split("/");
  if (kind === "home") {
    const sorted = (items: any[]) =>
      items.sort((a, b) => b.updated.localeCompare(a.updated));
    const cases = sorted(await db.getAll("cases")),
      refs = sorted(await db.getAll("refs"));
    return { cases, refs, year: schoolYear(), config: preferences() };
  }
  if (kind === "upload") return addFile(body.get("file"), body.get("preview"));
  if (kind === "files") return fileById(id);
  if (kind === "refs") {
    const old = id ? await db.get(kind, id) : null;
    const ref = { active: true, ...old, ...body, updated: now() };
    check(
      ref.version.trim() && ref.subject.trim() && ref.year.trim(),
      "請填妥版本、學年及科目。",
    );
    await db.put(kind, ref, ref.id);
    return ref;
  }
  if (kind !== "cases") throw Error("未知的工作。");
  if (!id) {
    const {
      title,
      subject,
      year,
      unit,
      stage,
      group,
      files,
      extra = [],
      demo = false,
    } = body;
    check(
      [title, subject, year, unit, stage, group].every((t) => t.trim()),
      "請填妥教材及班組資料。",
    );
    check(files.length, "請至少選擇一份受審文件。");
    const refs = await Promise.all(body.refs.map((key) => db.get("refs", key)));
    check(
      refs.every((r) => r.active),
      "有參考資料已停用，請重選。",
    );
    refs.push(
      ...extra.map((f) => ({
        ...f,
        type: f.role,
        version: "本次",
        criteria: "",
      })),
    );
    const all = [...files, ...refs];
    check(
      new Set(
        all.flatMap((f) =>
          f.paired ? [f.digest, f.paired.digest] : [f.digest],
        ),
      ).size ===
        all.length + all.filter((f) => f.paired).length,
      "文件內容重複，請移除重複檔案。",
    );
    for (const f of [...files, ...refs.slice(body.refs.length)]) {
      if (f.paired) check(f.confirmed, "請先核對並確認 Word 和 PDF 版本相同。");
      if (!f.layout?.missing.length) continue;
      const data = await fileById(f.id);
      delete f.missingTexts;
      data.pages.forEach(
        (p) => (p.lines = p.lines.filter((l) => !l.supplement)),
      );
      for (const i of f.layout.missing) {
        const page = Number(f.assign?.[i]);
        if (!page) continue;
        check(
          Number.isInteger(page) && page >= 1 && page <= f.count,
          "補充文字頁碼無效。",
        );
        data.pages[page - 1].lines.push({
          t: data.paras[i],
          para: i,
          box: null,
          chars: [],
          supplement: true,
        });
      }
      data.assign = f.assign;
      await db.put("files", data, f.id);
    }
    return save({
      id: uid(),
      title,
      subject,
      year,
      unit,
      stage,
      group,
      files,
      refs,
      notes: [],
      versions: [],
      status: "待審核",
      mode: null,
      demo,
    });
  }
  if (method === "DELETE") return removeCase(id);
  const c = await caseById(id);
  check(c?.rev === body.rev, "記錄已變更，請重新開啟這宗審核。");
  const scope = covered(c);
  if (action === "merge" || action === "manual") {
    const batch = c.batches?.[body.index];
    check(
      batch &&
        !batch.carried &&
        batch.job === c.job &&
        batch.pages.every((k) => scope.has(k)),
      "請使用本次範圍內的批次。",
    );
  }
  if (action === "prepare") {
    Object.assign(c, await prepare(c, body.options));
    c.mode = "gemini";
  } else if (action === "merge") {
    const b = c.batches[body.index];
    const result = await analyse(c, b, body.text);
    check(!result.missing.length, "尚欠部分頁面，請補齊或人手核實。");
    c.notes.push(...result.added);
    b.done = true;
    b.received = now();
    b.count = result.added.length;
  } else if (action === "manual") {
    const b = c.batches[body.index];
    check(!!body.reason?.trim(), "請記錄已核實的頁面及結果。");
    if (body.text?.trim()) {
      const result = await analyse(c, b, body.text);
      c.notes.push(...result.added);
      b.count = result.added.length;
    }
    b.done = true;
    b.manual = body.reason;
    b.received = now();
  } else if (action === "final") {
    check(
      body.confirm === true &&
        c.status === "待確認" &&
        finished(c) &&
        scopeNotes(c).every((n) => ["deleted", "kept"].includes(n.state)),
      "請先完成所選頁面及相關建議的覆核。",
    );
    const { annotate } = await import("./documents");
    const { author } = preferences();
    const v = {
      id: uid(),
      date: now(),
      scope: [...scope],
      notes: scopeNotes(c).filter((n) => n.state === "kept"),
      batches: c.batches,
    };
    const outputs = [];
    for (const [index, f] of c.files.entries()) {
      if (!fileRange(f, index, scope)) continue;
      const data = await fileById(f.id);
      if (f.ext === "docx" && (f.paired || fileRange(f, index, scope, true))) {
        for (const n of v.notes.filter((n) => n.file === f.id))
          check(
            wordParaAllowed(data, n.para, n.page, scope, index),
            "第 " +
              (n.page + 1) +
              " 頁的 Word 批註段落在審查範圍外，請重新定位。",
          );
      }
      check(
        data.digest === f.digest && data.paired?.digest === f.paired?.digest,
        "原檔版本已變更。",
      );
      outputs.push([
        v.id + "/" + f.id,
        await annotate(
          data,
          v.notes.filter((n) => n.file === f.id),
          author,
        ),
      ]);
    }
    c.versions.push(v);
    c.status = "已完成";
    return save(c, outputs);
  } else if (method === "PUT") {
    check(
      new Set(body.notes.map((n) => n.id)).size === body.notes.length,
      "重複的附註。",
    );
    const outside = c.notes.filter(
      (n) => !pageAllowed(c, n.file, n.page, scope),
    );
    for (const n of body.notes) {
      check(
        pageAllowed(c, n.file, n.page, scope) &&
          !outside.some((o) => o.id === n.id),
        "請在本次審查範圍內定位附註。",
      );
      const f = c.files.find((f) => f.id === n.file),
        old = c.notes.find((x) => x.id === n.id);
      check(
        f &&
          n.page >= 0 &&
          n.page < f.count &&
          n.text.trim() &&
          n.category.trim() &&
          ["kept", "pending", "deleted"].includes(n.state),
        "附註內容或位置無效。",
      );
      check(
        !n.citation ||
          JSON.stringify(n.citation) === JSON.stringify(old?.citation),
        "引用來源未經核實。",
      );
      if (n.state === "kept") {
        check(
          n.box?.length === 4 &&
            n.box.every(Number.isFinite) &&
            n.box[2] > n.box[0] &&
            n.box[3] > n.box[1],
          "請先定位附註。",
        );
        if (f.ext === "docx")
          check(
            Number.isInteger(n.para) &&
              n.para >= 0 &&
              n.para < (await fileById(f.id)).paras.length,
            "請先選擇 Word 批註段落。",
          );
      }
    }
    check(
      scopeNotes(c).every((a) => body.notes.some((n) => n.id === a.id)),
      "請逐項處理舊建議。",
    );
    c.notes = [...body.notes, ...outside];
  } else throw Error("不支援的動作。");
  c.status =
    finished(c) && !scopeNotes(c).some((n) => n.state === "pending")
      ? "待確認"
      : "審核中";
  return save(c);
}
export async function example() {
  const title = "光與影 · 習作 A 和 B";
  const existing = (await api("home")).cases.find(
    (c) => c.demo && c.title === title,
  );
  if (existing) return existing;
  const files = [];
  for (const [nam, role] of [
    ["A.docx", "習作 A"],
    ["B.pdf", "習作 B"],
    ["C.pdf", "課文"],
    ["R.pdf", "科組教師手冊"],
  ]) {
    const blob = await (await fetch("/demo/" + nam)).blob();
    const f = await addFile(
      new File([blob], "光與影 · " + role + nam.slice(1)),
    );
    files.push({ ...f, role });
  }
  return api("cases", {
    title,
    unit: "單元一",
    subject: "科學科",
    stage: "高小",
    group: "輕度",
    year: schoolYear(),
    files: files.slice(0, 2),
    extra: files.slice(2),
    refs: [],
    demo: true,
  });
}
export async function clearData() {
  const db = await open,
    tx = db.transaction(stores, "readwrite");
  for (const name of stores) tx.objectStore(name).clear();
  await tx.done;
  clearPreferences();
  if (import.meta.env.MODE !== "portable" && globalThis.chrome?.runtime?.id)
    await chrome.storage.session.clear();
}
export async function backup() {
  const db = await open,
    tx = db.transaction(stores),
    z = new JSZip();
  const parts: any = {
    format: "curriculum-teacher-1",
    preferences: preferences(),
  };
  for (const key of stores) {
    const s = tx.objectStore(key);
    const keys = await s.getAllKeys(),
      values = await s.getAll();
    parts[key] = keys.map((k, i) => [k, values[i]]);
  }
  const used = new Set([
    ...parts.cases.flatMap(([, c]) => [...c.refs, ...c.files].map((f) => f.id)),
    ...parts.refs.map(([id]) => id),
  ]);
  parts.files = parts.files.filter(([id]) => used.has(id));
  for (const [key, f] of parts.files) {
    z.file(key + "/source", await f.source.arrayBuffer());
    delete f.source;
    for (const [i, p] of f.pages.entries()) {
      z.file(key + "/" + i, await p.image.arrayBuffer());
      delete p.image;
    }
  }
  for (const pair of parts.copies) {
    z.file("out/" + pair[0], await pair[1].arrayBuffer());
    pair[1] = null;
  }
  z.file("catalog.json", JSON.stringify(parts));
  download(
    await z.generateAsync({ type: "blob" }),
    "特校課審通備份_" + now().slice(0, 10) + ".zip",
  );
}
export async function restore(file: File) {
  const db = await open;
  check(
    !(await db.count("cases")) && !(await db.count("refs")),
    "還原只限空白工作區，請先備份現有資料。",
  );
  const z = await JSZip.loadAsync(file, { checkCRC32: true });
  const parts = JSON.parse(
    (await z.file("catalog.json")?.async("string")) || "{}",
  );
  check(
    parts.format === "curriculum-teacher-1",
    "請選取特校課審通教師版的完整備份。",
  );
  const restoredPreferences =
    parts.preferences && validatePreferences(parts.preferences);
  const { digest } = await import("./documents");
  for (const [key, f] of parts.files) {
    const bytes = await z.file(key + "/source").async("arraybuffer");
    check(
      key === f.id && (await digest(bytes)) === f.digest,
      "備份原檔驗證失敗。",
    );
    f.source = new File([bytes], f.name);
    for (const [i, p] of f.pages.entries())
      p.image = new Blob([await z.file(key + "/" + i).async("arraybuffer")], {
        type: "image/png",
      });
  }
  for (const pair of parts.copies)
    pair[1] = await z.file("out/" + pair[0]).async("blob");
  const tx = db.transaction(stores, "readwrite");
  try {
    check(
      !(await tx.objectStore("cases").count()) &&
        !(await tx.objectStore("refs").count()),
      "還原只限空白工作區。",
    );
    for (const name of stores)
      for (const [key, value] of parts[name])
        tx.objectStore(name).add(value, key);
    await tx.done;
  } catch {
    try {
      tx.abort();
    } catch {}
    await tx.done.catch(() => {});
    throw Error("備份無效或空間不足，沒有覆寫原有記錄。");
  }
  if (restoredPreferences) savePreferences(restoredPreferences);
}
export async function cleanTemp() {
  const db = await open,
    home = await api("home");
  const used = new Set(
    [...home.refs, ...home.cases.flatMap((c) => [...c.files, ...c.refs])].map(
      (f) => f.id,
    ),
  );
  for (const k of await db.getAllKeys("files")) {
    if (
      !used.has(k) &&
      (await db.get("files", k)).created < Date.now() - 86400000
    )
      await db.delete("files", k);
  }
}
