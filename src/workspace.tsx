import {
  covered,
  fileRange,
  scopeNotes,
  pageAllowed,
  pageId,
  keyOf,
  allKeys,
  completedPages,
  fileKeys,
  wordParaAllowed,
} from "./scope";
import { useState, useEffect, useRef } from "react";
import { Case, api, Doc, Modal, Spin, Select, Status, Source } from "./ui";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Minus,
  Trash2,
  RotateCcw,
  Pencil,
  BookOpen,
  FileCheck2,
  Download,
  ScanLine,
  Sparkles,
  CloudCheck,
  X,
  History,
  MapPin,
  TextSelect,
} from "lucide-react";
import { PageImage } from "./ui";
import { ReviewModal } from "./gemini";
import { downloadCopy, finished } from "./store";
function style(box, p) {
  return {
    left: (box[0] * 100) / p.w + "%",
    top: (box[1] * 100) / p.h + "%",
    width: ((box[2] - box[0]) * 100) / p.w + "%",
    height: ((box[3] - box[1]) * 100) / p.h + "%",
  };
}
function paragraphOptions(info, note, paired) {
  const lines = info.pages[note.page]?.lines || [];
  const here = new Set(lines.map((l) => l.para));
  const elsewhere = new Set(
    info.pages.flatMap((p) => p.lines.map((l) => l.para)),
  );
  const suggested = new Set(lines.map((l) => l.suggested));
  const possible = new Set(lines.flatMap((l) => l.candidates || []));
  const norm = (t: string) => t.normalize("NFKC").replace(/\s+/gu, "");
  const quote = note.region ? "" : norm(note.quote || "");
  return info.paras
    .flatMap((s: string, i: number) => {
      if (paired && !here.has(i) && elsewhere.has(i)) return [];
      const matches = quote && norm(s).includes(quote);
      let rank = here.has(i)
        ? 0
        : suggested.has(i)
          ? 1
          : possible.has(i)
            ? 2
            : 3;
      const hint = paired
        ? ["本頁", "前後文相符", "可能相符", "待確認"][rank] + " · "
        : "";
      if (matches) rank -= 4;
      const kind = info.objects?.includes(i) ? "【文字方塊】" : "";
      const context =
        paired && !here.has(i) && info.paras[i - 1]
          ? "　前文「" + info.paras[i - 1].slice(0, 20) + "」"
          : "";
      return [
        {
          rank,
          value: i,
          label:
            hint +
            (i + 1) +
            "　" +
            kind +
            (s || "圖片段落").slice(0, 65) +
            context,
        },
      ];
    })
    .sort((a, b) => a.rank - b.rank);
}
function Canvas({
  id,
  page,
  p,
  notes,
  zoom,
  active,
  focus,
  mode,
  select,
}: any) {
  const paper = useRef<HTMLDivElement>(null);
  const [start, begin] = useState<any>(),
    [rect, draw] = useState<any>();
  useEffect(() => {
    paper.current
      ?.querySelector(".mark.active")
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [active, id, page]);
  function point(e) {
    const r = paper.current.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * p.w,
      Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * p.h,
    ];
  }
  function box(e) {
    const end = point(e);
    return [
      Math.min(start[0], end[0]),
      Math.min(start[1], end[1]),
      Math.max(end[0], start[0]),
      Math.max(end[1], start[1]),
    ];
  }
  function end(e) {
    if (mode === "area" && start) {
      const b = box(e);
      begin(null);
      draw(null);
      if (b[2] - b[0] > 3 && b[3] - b[1] > 3)
        select({ box: b, region: true, quote: "框選範圍", para: null });
    }
  }
  function line(l, e) {
    if (mode !== "line") return;
    const sel = window.getSelection();
    let quote = sel?.toString().trim();
    let box = l.box;
    if (!quote || !l.t.includes(quote)) quote = l.t;
    else if (
      l.t.indexOf(quote) === l.t.lastIndexOf(quote) &&
      l.chars?.length === l.t.length
    ) {
      const i = l.t.indexOf(quote),
        a = l.chars.slice(i, i + quote.length);
      box = [
        Math.min(...a.map((b) => b[0])),
        Math.min(...a.map((b) => b[1])),
        Math.max(...a.map((b) => b[2])),
        Math.max(...a.map((b) => b[3])),
      ];
    }
    select({ box, quote, region: false, para: l.para ?? null });
  }
  return (
    <div
      ref={paper}
      className={"paper " + mode}
      style={{ width: zoom + "%", aspectRatio: p.w + "/" + p.h }}
      onPointerDown={(e) => {
        if (mode === "area") {
          begin(point(e));
          paper.current.setPointerCapture(e.pointerId);
        }
      }}
      onPointerMove={(e) => {
        if (start) draw(box(e));
      }}
      onPointerUp={end}
    >
      <PageImage image={p.image} />
      {p.lines
        .filter((l) => l.box)
        .map((l, i) => (
          <span
            className="linebox"
            key={i}
            onMouseUp={(e) => line(l, e)}
            style={{
              ...style(l.box, p),
              fontSize: (100 * (l.box[3] - l.box[1])) / p.w + "cqw",
            }}
            ref={(el) => {
              if (el) {
                el.style.transform = "";
                el.style.transform =
                  "scaleX(" +
                  el.clientWidth / Math.max(1, el.scrollWidth) +
                  ")";
              }
            }}
          >
            {l.t}
          </span>
        ))}
      {notes.map(
        (n) =>
          n.box && (
            <button
              key={n.id}
              style={style(n.box, p)}
              className={
                "mark " +
                (n.id === active ? "active " : "") +
                (n.region ? "region" : "")
              }
              onClick={() => focus(n)}
              title={n.text}
            >
              <span>{n.num}</span>
            </button>
          ),
      )}
      {rect && <div className="drawing" style={style(rect, p)} />}
    </div>
  );
}
export function Workspace({
  initial,
  config,
  exit,
}: {
  initial: Case;
  config: any;
  exit: any;
}) {
  const [c, set] = useState<Case>(initial);
  function firstSelected(x) {
    const scope = covered(x);
    for (const [i, f] of x.files.entries()) {
      const p = fileKeys(f, i).findIndex((k) => scope.has(k));
      if (p >= 0) return { id: f.id, p };
    }
    return { id: x.files[0].id, p: 0 };
  }
  const [fid, file] = useState(() => firstSelected(c).id),
    [page, pg] = useState(() => firstSelected(c).p),
    [info, data] = useState<any>(),
    [zoom, scale] = useState(100);
  const [active, activate] = useState(""),
    [tab, filter] = useState("all"),
    [modal, show] = useState(""),
    [view, source] = useState<any>(),
    [err, error] = useState(""),
    [busy, wait] = useState("");
  const [edit, editNote] = useState<any>(),
    [mode, action] = useState(""),
    [version, hist] = useState(c.versions.length - 1);
  const [severity, sev] = useState("全部程度");
  const complete = c.status === "已完成",
    final = modal === "final";
  const path = "cases/" + c.id;
  const f = c.files.find((f) => f.id === fid);
  const p = info?.id === fid ? info.pages[page] : null;
  const scope = covered(c),
    total = allKeys(c).length,
    partial = scope.size < total;
  const current = pageId(keyOf(c.files.indexOf(f)), page),
    allowed = scope.has(current);
  const showScope = covered(c, final ? c : c.versions[version]);
  const notes = scopeNotes(c).map((n, i) => ({ ...n, num: i + 1 }));
  const valid = notes.filter((n) => n.state === "kept");
  const pending = notes.filter((n) => n.state === "pending");
  const shown = notes.filter(
    (n) =>
      (tab === "all" ? n.state !== "deleted" : n.state === tab) &&
      (severity === "全部程度" || n.severity === severity),
  );
  const onpage = notes.filter(
    (n) => n.state !== "deleted" && n.file === fid && n.page === page,
  );
  const missing = (n) =>
    !n.box ||
    (c.files.find((f) => f.id === n.file).ext === "docx" && n.para == null);
  useEffect(() => {
    let live = true;
    api("files/" + fid)
      .then((d) => {
        if (live) data(d);
      })
      .catch((e) => error(e.message));
    return () => {
      live = false;
    };
  }, [fid]);
  const [incoming, setReply] = useState<any>();
  function receive(reply) {
    if (reply?.job !== c.job || reply?.id !== c.id || complete) return false;
    if (edit || busy || mode) {
      error("暫未匯入，請完成編輯後在 Gemini 再交回一次。");
      return false;
    }
    setReply({ ...reply, nonce: crypto.randomUUID() });
    show("run");
    chrome.storage.session.remove("reply");
    return true;
  }
  useEffect(() => {
    if (import.meta.env.MODE === "portable" || !globalThis.chrome?.runtime?.id)
      return;
    let live = true;
    const listener = (message, sender, respond) => {
      if (message.kind !== "reply" || sender.id !== chrome.runtime.id) return;
      Promise.all([
        chrome.tabs.getCurrent(),
        chrome.storage.session.get("reply"),
      ]).then(([t, data]) =>
        respond({ ok: live && t?.id === message.owner && receive(data.reply) }),
      );
      return true;
    };
    chrome.runtime.onMessage.addListener(listener);
    if (new URLSearchParams(location.search).get("case") === c.id) {
      chrome.storage.session.get("reply").then(({ reply }) => {
        if (live && receive(reply))
          window.history.replaceState({}, "", location.pathname);
      });
    }
    return () => {
      live = false;
      chrome.runtime.onMessage.removeListener(listener);
    };
  }, [c, edit, busy, mode]);
  async function send(route, body, method = "POST") {
    if (busy) return;
    wait(route === "/final" ? "正在產生文件…" : "正在儲存…");
    error("");
    try {
      let updated = await api(path + route, { ...body, rev: c.rev }, method);

      set(updated);
      show("");
      editNote(null);
      action("");
      if (route === "/final") {
        hist(updated.versions.length - 1);
        show("downloads");
      }

      return updated;
    } catch (e) {
      error(e.message);
    } finally {
      wait("");
    }
  }
  const save = (list: any[]) =>
    send("", { notes: list.map(({ num, ...n }) => n) }, "PUT");
  function update(n, o) {
    save(notes.map((a) => (a.id === n.id ? { ...a, ...o } : a)));
  }
  function focus(n, jump = true) {
    if (mode) return;
    activate(n.id);
    file(n.file);
    pg(n.page);
    if (jump) {
      if (!shown.some((a) => a.id === n.id)) {
        filter("all");
        sev("全部程度");
      }
      setTimeout(
        () =>
          document
            .getElementById("note" + n.id)
            ?.scrollIntoView({ behavior: "smooth", block: "nearest" }),
        50,
      );
    }
  }
  function select(o) {
    if (!allowed) {
      error("這一頁不在本次審查範圍，請切換至已選頁面。");
      return;
    }
    const n = edit || {
      id: crypto.randomUUID(),
      manual: true,
      text: "",
      category: "人手意見",
      kind: "人手附註",
      severity: "建議改善",
    };
    if (
      o.region &&
      n.file === fid &&
      n.page === page &&
      p.lines.some((l) => l.supplement && l.para === n.para)
    )
      o = { ...o, para: n.para, quote: n.quote };
    editNote({
      ...n,
      ...o,
      file: fid,
      page,
      objectAnchor: info?.objects?.includes(o.para),
    });
    action("");
    show("edit");
  }
  function commit() {
    const n = { ...edit, state: "kept" };
    if (
      f.ext === "docx" &&
      (partial || f.paired) &&
      (!info ||
        info.id !== fid ||
        !wordParaAllowed(info, n.para, n.page, scope, c.files.indexOf(f)))
    ) {
      error("此段落在本次審查範圍外，請選擇對應頁面的段落。");
      return;
    }
    if (!n.citation && n.kind !== "人手附註")
      n.kind = n.severity === "待核實" ? "待人手核實" : "教學專業建議";
    save(
      notes.some((a) => a.id === n.id)
        ? notes.map((a) => (a.id === n.id ? n : a))
        : [...notes, n],
    ).then((res) => {
      if (res) {
        filter("all");
        sev("全部程度");
        focus(n);
      }
    });
  }
  function move(dir) {
    const i = shown.findIndex((n) => n.id === active);
    focus(shown[(i + dir + shown.length) % shown.length]);
  }
  const history = (
    <button
      onClick={() => {
        hist(c.versions.length - 1);
        show("downloads");
      }}
    >
      <History />
      正式版本 ({c.versions.length})
    </button>
  );
  const alert = err && (
    <div className="error between">
      {err}
      <button className="icon" onClick={() => error("")}>
        <X />
      </button>
    </div>
  );
  const close = () => {
    if (!busy) {
      show("");
      editNote(null);
      error("");
    }
  };
  return (
    <div className="work">
      <header className="workhead">
        <button
          aria-label="返回"
          className="icon"
          disabled={!!busy}
          onClick={exit}
        >
          <ArrowLeft />
        </button>
        <div className="grow">
          <h2>{c.title}</h2>
          <small>
            {c.demo ? "示範教材 · " : ""}
            {[c.year, c.subject, c.stage, c.group, c.unit].join(" · ")}
          </small>
        </div>
        <Status value={c.status} />
        <span className="savelabel">
          {busy ? <Spin /> : <CloudCheck />}
          {busy || "已儲存"}
        </span>
        {c.versions.length > 0 && history}
        {complete ? (
          <button disabled={!!busy} onClick={() => save(notes)}>
            重新編輯
          </button>
        ) : (
          <>
            <button
              disabled={!!busy || !!mode}
              onClick={() => {
                setReply(null);
                show("run");
              }}
            >
              <Sparkles />
              Gemini 自檢
            </button>
            <button
              className="primary"
              disabled={!!busy || !!pending.length || !finished(c) || !!mode}
              onClick={() => show("final")}
            >
              <FileCheck2 />
              確認定稿
            </button>
          </>
        )}
      </header>
      {!modal && alert}
      <div className="split">
        <section className="viewer">
          <div className="viewerbar">
            <Doc ext={f.ext} />
            <Select
              label="切換教材"
              className="filepicker"
              value={fid}
              change={(id) => {
                file(id);
                pg(
                  Math.max(
                    0,
                    fileKeys(
                      c.files.find((f) => f.id === id),
                      c.files.findIndex((f) => f.id === id),
                    ).findIndex((k) => scope.has(k)),
                  ),
                );
                activate("");
              }}
              options={c.files.map((f) => ({
                label: f.role + " · " + f.name,
                value: f.id,
              }))}
            />
            <div className="row">
              <button
                className="icon"
                aria-label="縮小"
                onClick={() => scale(Math.max(60, zoom - 10))}
              >
                <Minus />
              </button>
              {zoom}%
              <button
                className="icon"
                aria-label="放大"
                onClick={() => scale(Math.min(220, zoom + 10))}
              >
                <Plus />
              </button>
            </div>
          </div>
          {f.ext === "docx" && (
            <small className="approx">
              {f.paired
                ? "精準審核 · 以 PDF 選頁及預覽，批註輸出至 Word 原稿"
                : "Word 近似預覽 · 文字方塊會展開顯示，分頁及圖像可能與原稿不同。"}
              {f.layout?.missing.some((i) => !f.assign?.[i]) &&
                "　部分文字方塊未完全配對，請對照原稿。"}
            </small>
          )}
          {partial && (
            <div className={"scope-strip" + (!allowed ? " skipped" : "")}>
              <strong>
                {!allowed
                  ? "本次未審"
                  : completedPages(c).has(current)
                    ? "已核對"
                    : "待審查"}{" "}
                · 第 {page + 1} 頁
              </strong>
              <span>
                本文件選取　{fileRange(f, c.files.indexOf(f), scope) || "無"}
              </span>
            </div>
          )}
          {mode && (
            <div className="pickbar">
              <button
                className={mode === "line" ? "accent" : ""}
                onClick={() => action("line")}
              >
                <TextSelect />
                選取文字
              </button>
              <button
                className={mode === "area" ? "accent" : ""}
                onClick={() => action("area")}
              >
                <ScanLine />
                框選範圍
              </button>
              <span>
                {mode === "line"
                  ? "點按原文一行或拖選文字"
                  : "在頁面上拖曳選取範圍"}
              </span>
              <button
                className="icon"
                onClick={() => {
                  action("");
                  editNote(null);
                }}
              >
                <X />
              </button>
            </div>
          )}
          {p?.lines.some((l) => l.supplement) && (
            <details className="supplements">
              <summary>
                本頁已補入的 Word 文字方塊 · 如需定位，請框選原圖
              </summary>
              {p.lines
                .filter((l) => l.supplement)
                .map((l) => (
                  <p key={l.para}>{l.t}</p>
                ))}
            </details>
          )}
          {p?.ocr && (
            <div className="warn">本頁經文字辨識，請核對原圖和附註位置。</div>
          )}
          <div className="pagearea" key={fid + page}>
            {p ? (
              <Canvas
                {...{
                  id: fid,
                  page,
                  p,
                  notes: onpage,
                  zoom,
                  active,
                  focus,
                  mode,
                  select,
                }}
              />
            ) : (
              <Spin />
            )}
          </div>
          <div className="pagefoot">
            <button
              className="icon"
              disabled={!page}
              onClick={() => pg(page - 1)}
            >
              <ChevronLeft />
            </button>
            第 {page + 1} / {f.count} 頁
            <button
              className="icon"
              disabled={page + 1 === f.count}
              onClick={() => pg(page + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        </section>
        <section className="comments">
          <div className="commenthead">
            <div className="between">
              <h2>
                審核建議 <span>{notes.length}</span>
              </h2>
              {!complete && (
                <button
                  className="accent"
                  disabled={!!busy || !allowed || !!mode}
                  onClick={() => {
                    editNote(null);
                    action("line");
                  }}
                >
                  <Plus />
                  新增附註
                </button>
              )}
            </div>
            <div className="between">
              <button className="link" onClick={() => show("refs")}>
                <BookOpen />
                審核依據 ({c.refs.length})
              </button>
              <small>
                {c.batches
                  ? "已核對 " +
                    c.batches.filter((b) => b.done).length +
                    " / " +
                    c.batches.length +
                    " 批"
                  : "尚未建立批次"}
              </small>
            </div>
            {partial && (
              <small className="scope-label">
                局部審查 · 已選 {scope.size} / {total} 頁
                {c.notes.length > notes.length
                  ? " · 範圍外另有 " +
                    (c.notes.length - notes.length) +
                    " 則記錄"
                  : ""}
              </small>
            )}
            <div className="tabs">
              {[
                ["all", "全部"],
                ["pending", "待覆核"],
                ["kept", "已保留"],
                ["deleted", "已刪除"],
              ].map(([k, l]) => (
                <button
                  key={k}
                  className={tab === k ? "current" : ""}
                  onClick={() => filter(k)}
                >
                  {l}{" "}
                  {
                    notes.filter((n) =>
                      k === "all" ? n.state !== "deleted" : n.state === k,
                    ).length
                  }
                </button>
              ))}
            </div>
          </div>
          <div className="navnotes">
            <Select
              label="篩選程度"
              value={severity}
              change={sev}
              options={["全部程度", "必須修訂", "建議改善", "待核實"]}
            />
            <div className="row">
              <button
                disabled={!shown.length || !!mode}
                onClick={() => move(-1)}
              >
                <ChevronLeft />
                上一項
              </button>
              <button
                disabled={!shown.length || !!mode}
                onClick={() => move(1)}
              >
                下一項
                <ChevronRight />
              </button>
            </div>
          </div>
          <div className="notelist">
            {shown.map((n) => (
              <article
                key={n.id}
                id={"note" + n.id}
                className={active === n.id ? "focused" : ""}
                onClick={() => focus(n, false)}
              >
                <div className="row">
                  <b className="number">{n.num}</b>
                  <strong>{n.category}</strong>
                  <span
                    className={
                      "severity s" +
                      ["必須修訂", "建議改善", "待核實"].indexOf(n.severity)
                    }
                  >
                    {n.severity}
                  </span>
                  {n.state === "kept" && <Check className="green" />}
                </div>
                <small>
                  {c.files.find((f) => f.id === n.file).role} · 第 {n.page + 1}{" "}
                  頁 · {n.kind}
                </small>
                {n.quote && <blockquote>{n.quote}</blockquote>}
                <div className="noteText">{n.text}</div>
                {n.objectAnchor && (
                  <small>
                    Word 批註會附於文字方塊所屬物件，並列出方塊原文。
                  </small>
                )}
                {n.citation && (
                  <button className="cite" onClick={() => source(n.citation)}>
                    <BookOpen />
                    {n.citation.name} · 第 {n.citation.page + 1} 頁<br />「
                    {n.citation.quote}」
                  </button>
                )}
                {missing(n) && (
                  <div className="warn">
                    {n.box
                      ? import.meta.env.MODE === "portable" &&
                        c.files.some(
                          (file) => file.id === n.file && file.paired,
                        )
                        ? "PDF 已標記，Word 批註仍待定位。按「修改」選擇對應的 Word 段落。"
                        : "按「修改」選擇 Word 批註段落，或按「定位」重選原文。"
                      : "按「定位」後點選原文或框選範圍，再確認批註位置。"}
                  </div>
                )}
                {!complete && (
                  <div
                    className="noteactions"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {n.state === "deleted" ? (
                      <button onClick={() => update(n, { state: "pending" })}>
                        <RotateCcw />
                        還原
                      </button>
                    ) : (
                      <>
                        {missing(n) ? (
                          <button
                            className="accent"
                            onClick={() => {
                              focus(n);
                              editNote(n);
                              action("line");
                            }}
                          >
                            <MapPin />
                            定位
                          </button>
                        ) : n.state !== "kept" ? (
                          <button
                            className="accent"
                            disabled={!!busy}
                            onClick={() => update(n, { state: "kept" })}
                          >
                            <Check />
                            保留
                          </button>
                        ) : (
                          <button
                            onClick={() => update(n, { state: "pending" })}
                          >
                            <RotateCcw />
                            撤回
                          </button>
                        )}
                        <button
                          disabled={!!busy || !!mode}
                          onClick={() => {
                            focus(n);
                            editNote(n);
                            show("edit");
                          }}
                        >
                          <Pencil />
                          修改
                        </button>
                        <button
                          disabled={!!busy}
                          onClick={() => update(n, { state: "deleted" })}
                        >
                          <Trash2 />
                          刪除
                        </button>
                      </>
                    )}
                  </div>
                )}
              </article>
            ))}
            {!shown.length && (
              <div className="empty">
                <FileCheck2 />
                {!c.mode && !notes.length
                  ? "建立批次或載入示範回覆"
                  : "沒有符合條件的建議"}
                {!complete && !finished(c) && (
                  <button
                    className="primary"
                    onClick={() => {
                      setReply(null);
                      show("run");
                    }}
                  >
                    開始 Gemini 自檢
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="progress">
            {!finished(c) && (
              <button className="link" onClick={() => show("run")}>
                完成批次後定稿
              </button>
            )}
            <span>
              已覆核 {notes.length - pending.length} / {notes.length} 項
            </span>
            <progress
              value={notes.length - pending.length}
              max={notes.length || 1}
            />
          </div>
        </section>
      </div>
      {modal === "run" && (
        <ReviewModal
          key={incoming?.nonce || "current"}
          c={c}
          change={(x) => {
            if (x.job !== c.job) {
              const start = firstSelected(x);
              file(start.id);
              pg(start.p);
              activate("");
            }
            set(x);
            filter("all");
            sev("全部程度");
          }}
          close={() => {
            setReply(null);
            close();
          }}
          start={
            incoming?.index ??
            Math.max(0, c.batches?.findIndex((b) => !b.done) ?? 0)
          }
          reply={incoming}
        />
      )}
      {modal === "refs" && (
        <Modal title="本次審核依據" close={close}>
          <section>
            {!c.refs.length && <p>本次未指定參考文件。</p>}
            {c.refs.map((r) => (
              <div key={r.id}>
                <button className="link" onClick={() => source(r)}>
                  <BookOpen />
                  {r.name}
                </button>
                <small>
                  {r.type} · {r.version}
                </small>
                <p className="noteText">{r.criteria}</p>
              </div>
            ))}
          </section>
        </Modal>
      )}
      {view && (
        <Source file={view} page={view.page} close={() => source(null)} />
      )}
      {modal === "edit" && edit && (
        <Modal
          title={
            edit.id && notes.some((n) => n.id === edit.id)
              ? "修改附註"
              : "新增人手附註"
          }
          close={close}
        >
          <section>
            <div className="between">
              <small>
                第 {edit.page + 1} 頁 · {edit.quote}
              </small>
              <button
                onClick={() => {
                  show("");
                  action("line");
                }}
              >
                <MapPin />
                重新定位
              </button>
            </div>
            {f.ext === "docx" && info?.id === fid && (
              <label>
                Word 批註段落{edit.region ? "（框選位置需指定對應段落）" : ""}
                <Select
                  value={edit.para ?? ""}
                  options={[
                    { value: "", label: "請選擇段落" },
                    ...paragraphOptions(info, edit, f.paired),
                  ]}
                  change={(v) =>
                    editNote({
                      ...edit,
                      para: v === "" ? null : +v,
                      objectAnchor: v !== "" && info.objects?.includes(+v),
                    })
                  }
                />
              </label>
            )}
            {edit.objectAnchor && (
              <small>批註會附於所屬圖形或群組，並在批註列明方塊原文。</small>
            )}
            {f.paired &&
              edit.para != null &&
              !p?.lines.some((l) => l.para === edit.para) && (
                <div className="warn">
                  無法自動核實此段落的頁碼，請對照原稿確認後才保留。
                </div>
              )}
            <div className="fields two">
              <label>
                類別
                <input
                  value={edit.category}
                  onChange={(e) =>
                    editNote({ ...edit, category: e.target.value })
                  }
                />
              </label>
              <label>
                程度
                <Select
                  value={edit.severity}
                  options={["必須修訂", "建議改善", "待核實"]}
                  change={(severity) => editNote({ ...edit, severity })}
                />
              </label>
            </div>
            <label>
              修訂建議
              <textarea
                autoFocus
                rows={5}
                value={edit.text}
                onChange={(e) => editNote({ ...edit, text: e.target.value })}
              />
            </label>
            {edit.citation && (
              <label className="check">
                <input
                  type="checkbox"
                  checked
                  onChange={() =>
                    editNote({ ...edit, citation: null, kind: "人手附註" })
                  }
                />
                保留依據「{edit.citation.quote}」
              </label>
            )}
            {alert}
          </section>
          <footer>
            <button onClick={close}>取消</button>
            <button
              className="primary"
              disabled={
                !!busy ||
                !edit.text.trim() ||
                !edit.category.trim() ||
                missing(edit)
              }
              onClick={commit}
            >
              儲存並保留
            </button>
          </footer>
        </Modal>
      )}
      {(final || modal === "downloads") && (
        <Modal title={final ? "定稿預覽" : "正式版本下載"} close={close}>
          <section>
            {final ? (
              <p>
                只輸出以下 {valid.length} 則已保留附註。原文及原檔維持不變。
              </p>
            ) : (
              <Select
                value={version}
                options={c.versions.map((v, i) => ({
                  value: i,
                  label:
                    "版本 " +
                    (i + 1) +
                    " · " +
                    v.date.slice(0, 16).replace("T", " "),
                }))}
                change={(s) => hist(+s)}
              />
            )}
            <div className="scope-total">
              <strong>
                {showScope.size < total ? "局部審查" : "全份審查"} · 已核對{" "}
                {showScope.size} / {total} 頁
              </strong>
              {showScope.size < total && (
                <small>
                  輸出受審文件的完整副本，只在已選頁加入本次附註。完全未選的文件不輸出。
                </small>
              )}
              {c.files.some((f) => f.ext === "docx" && !f.paired) && (
                <small>快速審核的 Word 頁碼依近似預覽記錄。</small>
              )}
            </div>
            {c.files.map((f, i) => {
              const included = fileRange(f, i, showScope),
                excluded = fileRange(f, i, showScope, true);
              const ns = (
                final ? valid : c.versions[version]?.notes || []
              ).filter((n) => n.file === f.id);
              return (
                <div className="finalfile" key={f.id}>
                  <div className="row">
                    <Doc ext={f.ext} />
                    <strong className="grow wrap">
                      {f.name}（{ns.length}）
                    </strong>
                    {!final && included && (
                      <button
                        onClick={() =>
                          downloadCopy(c, version, f).catch((e) =>
                            window.alert(e.message),
                          )
                        }
                      >
                        <Download />
                        下載
                      </button>
                    )}
                  </div>
                  <div className="scope-details">
                    {included ? (
                      <strong>已審　第 {included} 頁</strong>
                    ) : (
                      <strong>本次未審 · 不輸出</strong>
                    )}
                    {included && excluded && (
                      <small>本次未審　第 {excluded} 頁</small>
                    )}
                  </div>
                  {ns.map((n) => (
                    <div key={n.id}>
                      <small>
                        第 {n.page + 1} 頁 · {n.quote}
                      </small>
                      <div className="noteText">
                        【{n.severity}｜{n.category}】{n.text}
                      </div>
                      {n.citation && (
                        <small>
                          依據：{n.citation.name} 第 {n.citation.page + 1} 頁「
                          {n.citation.quote}」
                        </small>
                      )}
                    </div>
                  ))}
                </div>
              );
            })}
            {alert}
          </section>
          {final && (
            <footer>
              <button onClick={close}>返回覆核</button>
              <button
                className="primary"
                disabled={!!busy}
                onClick={() => send("/final", { confirm: true })}
              >
                確認並產生正式文件
              </button>
            </footer>
          )}
        </Modal>
      )}
    </div>
  );
}
