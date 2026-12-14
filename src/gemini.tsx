import {
  allKeys,
  covered,
  completedPages,
  fileKeys,
  fileRange,
  selectedPages,
} from "./scope";
import { linePrompt } from "./reply";
import { useState, useEffect, useRef } from "react";
import {
  ArrowRight,
  Clipboard,
  ExternalLink,
  PanelsTopLeft,
  Download,
  Sparkles,
  ShieldCheck,
} from "lucide-react";
import { Modal, Select, Spin } from "./ui";
import { caseById, fileById, draft, download, api, check } from "./store";
import {
  packet,
  analyse,
  mockReply,
  pageId,
  keyOf,
  refId,
  lineId,
} from "./protocol";
const portable = import.meta.env.MODE === "portable";
const ext = !portable && !!globalThis.chrome?.runtime?.id;
const home = "https://gemini.google.com/app";
export function Photo({ data, alt }: any) {
  const [url, set] = useState("");
  useEffect(() => {
    if (!data) return;
    const u = URL.createObjectURL(data);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [data]);
  return url ? <img src={url} alt={alt} /> : null;
}
function Packet({ pack }: any) {
  return (
    <>
      <details className="payload">
        <summary>
          預覽審核指令及全部文字 · {pack.text.length.toLocaleString()} 字元
        </summary>
        <pre>{pack.text}</pre>
      </details>
      {pack.text.length > 24000 && (
        <div className="warn">
          本批內容較長，建議減少參考頁或每批頁數，避免回覆截斷。
        </div>
      )}
      {pack.images.length > 0 && (
        <>
          {portable && (
            <div className="warn">
              圖片已備妥，未附加。請下載並在 Gemini 親手附加。
            </div>
          )}
          <p>
            按縮圖下載對應頁面，送出前在 Gemini 選擇全部 {pack.images.length}{" "}
            個附件。圖片包含頁面上的所有可見資料。
          </p>
          <div className="pics">
            {pack.images.map((a) => (
              <button key={a.name} onClick={() => download(a.data, a.name)}>
                <Photo data={a.data} alt={a.name} />
                <span>
                  <Download />
                  {a.name}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
function Setup({ c, ready, stop }: any) {
  const [size, count] = useState(
      String(
        c.size ??
          (c.batches?.length > 1 &&
          [1, 2, 4, 6, 8].includes(c.batches[0].pages.length)
            ? c.batches[0].pages.length
            : 4),
      ),
    ),
    [visual, layout] = useState(c.visual ?? c.batches?.[0]?.visual ?? false),
    [refs, choose] = useState<string[]>(
      (c.selected || []).filter((k) => /^R[0-9]+-P/.test(k)),
    ),
    [criteria, use] = useState(!!c.useCriteria),
    [cross, setCross] = useState(
      c.cross ?? !!c.selected?.some((k) => !/^R[0-9]+-P/.test(k)),
    ),
    [files, docs] = useState<any[]>([]),
    [busy, set] = useState(false),
    [err, error] = useState("");
  const [omit, hide] = useState<string[]>(c.omit || []);
  const [inputs, setRanges] = useState<string[]>(() =>
    c.files.map((f, i) => fileRange(f, i, covered(c))),
  );
  const [reuse, setReuse] = useState(true);
  const { targets, errors } = selectedPages(c, inputs),
    wanted = new Set(targets),
    total = allKeys(c).length;
  const completed = completedPages(c),
    previous = targets.filter((k) => completed.has(k)).length;
  const remaining = targets.length - (reuse ? previous : 0),
    newBatches = Math.ceil(remaining / +size);
  useEffect(() => {
    Promise.all([...c.files, ...c.refs].map((f) => fileById(f.id)))
      .then((ds) => {
        docs(ds);
        if (!c.batches)
          choose(
            ds
              .slice(c.files.length)
              .flatMap((d, i) =>
                d.pages
                  .slice(0, c.demo ? 120 : 0)
                  .map((_, p) => pageId(refId(i), p)),
              ),
          );
      })
      .catch((e) => error(e.message));
  }, []);
  function toggle(k) {
    choose(refs.includes(k) ? refs.filter((s) => s !== k) : [...refs, k]);
  }
  async function prepare() {
    set(true);
    try {
      const updated = await api("cases/" + c.id + "/prepare", {
        rev: c.rev,
        options: {
          size,
          visual,
          refs,
          omit,
          useCriteria: criteria,
          targets,
          reuse,
          cross:
            cross &&
            remaining > 0 &&
            (newBatches > 1 || (previous > 0 && reuse)),
        },
      });
      if (ext && c.job) {
        const { link }: any = await chrome.storage.session
          .get("link")
          .catch(() => ({}));
        if (link?.id === c.id && link.job === c.job)
          await chrome.storage.session
            .remove(["link", "bound", "reply"])
            .catch(() => {});
      }
      ready(updated);
    } catch (e) {
      error(e.message);
    } finally {
      set(false);
    }
  }
  return (
    <>
      <section>
        <div className="safe">
          <ShieldCheck />
          本步只在瀏覽器內整理。請先移除姓名、學號及不適合外傳的內容。
        </div>
        <h3>檢查方式</h3>
        <div className="choices">
          {[false, true].map((v) => (
            <button
              key={String(v)}
              className={visual === v ? "selected" : ""}
              onClick={() => {
                layout(v);
                if (v) hide([]);
              }}
            >
              <strong>{v ? "文字及圖文版面" : "文字及課程核對"}</strong>
              <small>
                {v ? "另備頁面圖，檢查圖文與留白" : "題意、錯字、答案及分層"}
              </small>
            </button>
          ))}
        </div>
        {visual && (
          <div className="warn">
            圖片會顯示原頁全部內容。精準審核使用 PDF 原頁，快速審核的 Word
            圖像及分頁可能有偏差。不得上載敏感圖像。
          </div>
        )}
        <div className="between scope-title">
          <h3>
            審查頁碼{" "}
            <small>
              已選 {targets.length} / {total} 頁
            </small>
          </h3>
          <div className="row flex">
            {completed.size > 0 && (
              <button
                className="accent"
                onClick={() => {
                  setRanges(c.files.map((f, i) => fileRange(f, i, completed)));
                  setReuse(true);
                }}
              >
                只選已完成頁
              </button>
            )}
            <button
              onClick={() =>
                setRanges(
                  c.files.map((f, i) => fileRange(f, i, new Set(allKeys(c)))),
                )
              }
            >
              全部頁面
            </button>
          </div>
        </div>
        <small>
          按工作台的預覽頁碼輸入，例如 2-5,
          8。留空可略過整份文件。亦可展開勾選頁碼。
        </small>
        {c.files.some((f) => f.ext === "docx" && !f.paired) && (
          <small>Word 預覽分頁可能與原稿不同，請按頁面文字核對。</small>
        )}
        {c.files.map((m, i) => {
          const ids = fileKeys(m, i);
          const chosen = ids.filter((k) => wanted.has(k));
          const title =
            keyOf(i) + " · " + m.name + (m.paired ? "（按 PDF 頁碼）" : "");
          const update = (value: string) =>
            setRanges((prev) => prev.map((s, j) => (i === j ? value : s)));
          return (
            <div className="range-file" key={m.id}>
              <div className="between">
                <strong className="wrap">{title}</strong>
                <small>
                  {chosen.length
                    ? "已選 " + chosen.length + " / " + m.count + " 頁"
                    : errors[i]
                      ? "頁碼有誤"
                      : "本次未審"}
                </small>
              </div>
              {m.layout?.missing.some((i) => !m.assign?.[i]) && (
                <small>
                  部分文字方塊未完整配對，請對照原稿或用圖文模式補查。
                </small>
              )}
              <div className="range-entry">
                <input
                  type="text"
                  value={inputs[i]}
                  aria-label={keyOf(i) + " 審查頁碼"}
                  aria-invalid={!!errors[i]}
                  onChange={(e) => update(e.target.value)}
                  placeholder="留空略過本文件"
                />
                <button
                  onClick={() => update(m.count === 1 ? "1" : "1-" + m.count)}
                >
                  全選
                </button>
                <button onClick={() => update("")}>清空</button>
              </div>
              {errors[i] && (
                <div role="alert" className="error">
                  {errors[i]}
                </div>
              )}
              <details className="choosePages">
                <summary>
                  逐頁選擇{visual ? "及核對圖片" : "及排除個別文字行"}
                </summary>
                <div className="scope-scroll">
                  {files[i]?.pages.map((p, j) => {
                    const id = ids[j],
                      included = wanted.has(id);
                    return (
                      <div key={id} className="range-page">
                        <label className="check">
                          <input
                            type="checkbox"
                            aria-label={"審查 " + id}
                            checked={included}
                            onChange={() => {
                              const list = new Set(chosen);
                              if (included) list.delete(id);
                              else list.add(id);
                              update(fileRange(m, i, list));
                            }}
                          />
                          <b>{id}</b>
                          {completed.has(id) && <small>已完成</small>}
                          <span>
                            {p.lines
                              .map((l) => l.t)
                              .join(" ")
                              .slice(0, 42) || "〔沒有文字〕"}
                          </span>
                        </label>
                        {visual ? (
                          <details>
                            <summary>查看第 {j + 1} 頁</summary>
                            <Photo data={p.image} alt={id} />
                          </details>
                        ) : (
                          !!p.lines.length &&
                          included && (
                            <details>
                              <summary>
                                核對文字 · 已選{" "}
                                {
                                  p.lines.filter(
                                    (_, k) => !omit.includes(lineId(id, k)),
                                  ).length
                                }{" "}
                                / {p.lines.length} 行
                              </summary>
                              {p.lines.map((l, k) => {
                                const row = lineId(id, k);
                                return (
                                  <label className="check" key={row}>
                                    <input
                                      type="checkbox"
                                      checked={!omit.includes(row)}
                                      onChange={() =>
                                        hide(
                                          omit.includes(row)
                                            ? omit.filter((s) => s !== row)
                                            : [...omit, row],
                                        )
                                      }
                                    />
                                    {l.t}
                                  </label>
                                );
                              })}
                            </details>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              </details>
            </div>
          );
        })}
        {!targets.length && !errors.length && (
          <div className="warn">請至少選取一頁。</div>
        )}
        {completed.size > 0 && (
          <label className="check">
            <input
              type="checkbox"
              checked={reuse}
              onChange={(e) => setReuse(e.target.checked)}
            />
            沿用所選頁面中已完成的 {previous} 頁。新設定只適用於需要審查的頁面。
          </label>
        )}
        {c.batches && (
          <div className="warn">
            確定新範圍後會更換工作代號。尚未合併的回覆不能用於新批次，請先合併需要保留的建議。範圍外的附註會保留在此工作，本次不輸出。
          </div>
        )}
        {targets.length > 0 && targets.length < total && (
          <div className="safe">
            本次只審所選頁面。其餘頁面不會加入指令、對照文字或圖片。定稿時保留受審文件的全部頁面。
          </div>
        )}
        <div hidden={!remaining}>
          <h3>
            參考文件及對照教材 <small>勾選要提供的頁面</small>
          </h3>
          {!c.refs.length && (
            <p>沒有額外參考文件。只能作教學建議及一般校對。</p>
          )}
          {c.refs.map((m, i) => {
            const pages = files[c.files.length + i]?.pages || [],
              keys = pages.map((_, p) => pageId(refId(i), p));
            return (
              <details
                className="choosePages"
                key={m.id}
                open={pages.length <= 2}
              >
                <summary>
                  {m.name} · {keys.filter((k) => refs.includes(k)).length} /{" "}
                  {keys.length} 頁
                </summary>
                {keys.length > 1 && (
                  <button
                    onClick={() =>
                      choose(
                        keys.every((k) => refs.includes(k))
                          ? refs.filter((k) => !keys.includes(k))
                          : [...new Set([...refs, ...keys])],
                      )
                    }
                  >
                    全選或取消本文件
                  </button>
                )}
                {pages.map((p, j) => (
                  <label className="check" key={j}>
                    <input
                      type="checkbox"
                      checked={refs.includes(keys[j])}
                      onChange={() => toggle(keys[j])}
                    />
                    第 {j + 1} 頁　
                    {p.lines
                      .map((l) => l.t)
                      .join(" ")
                      .slice(0, 65) || "〔沒有文字〕"}
                  </label>
                ))}
              </details>
            );
          })}
          {c.refs.length > 0 && !refs.some((k) => k.startsWith("R")) && (
            <div className="warn">
              尚未勾選參考頁。系統只會送出你選取的內容，沒有指引原文便無法核實引用。
            </div>
          )}
          {c.refs.some((r) => r.criteria) && (
            <label className="check">
              <input
                type="checkbox"
                checked={criteria}
                onChange={() => use(!criteria)}
              />
              附加資料庫內已核實的自訂準則（包括所選文件的完整準則）
            </label>
          )}
          <div className="between batchline">
            <b>每批受審頁數</b>
            <Select
              options={["1", "2", "4", "6", "8"]}
              value={size}
              change={count}
            />
          </div>
          {(newBatches > 1 || (previous > 0 && reuse)) && (
            <label className="check">
              <input
                type="checkbox"
                checked={cross}
                onChange={(e) => setCross(e.target.checked)}
              />
              跨批核對，只加入本次所選的其他批次文字作對照
            </label>
          )}
        </div>
        {err && <div className="error">{err}</div>}
      </section>
      <footer>
        {stop && <button onClick={stop}>取消調整</button>}
        <button
          className="primary"
          disabled={busy || !files.length || !targets.length || !!errors.length}
          onClick={prepare}
        >
          {busy ? <Spin /> : <ArrowRight />}
          {!targets.length || errors.length
            ? "請選擇有效頁碼"
            : remaining
              ? "建立 " + newBatches + " 批並預覽"
              : "套用範圍並返回工作台"}
        </button>
      </footer>
    </>
  );
}
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const el = document.createElement("textarea");
    el.value = text;
    document.body.append(el);
    el.select();
    const done = document.execCommand("copy");
    el.remove();
    check(done, "請展開指令手動複製。");
  }
}
export function ReviewModal({ c, change, close, start = 0, reply }: any) {
  const [index, idx] = useState(start),
    [setup, reset] = useState(!c.batches),
    [pack, show] = useState<any>(),
    [result, preview] = useState<any>(),
    [text, set] = useState(""),
    [err, error] = useState(""),
    [msg, tip] = useState(""),
    [busy, wait] = useState(false),
    [manual, write] = useState(""),
    [missing, flag] = useState([]);
  const inbound = useRef(reply);
  const b = c.batches?.[index],
    key = c.id + "/" + c.job + "/" + index;
  const changeText = (s: string) => {
    set(s);
    preview(null);
    error("");
    tip("");
    flag([]);
    draft(key, s).catch((e) => error(e.message));
  };
  useEffect(() => {
    if (!b || setup) return;
    let live = true;
    show(null);
    preview(null);
    tip("");
    error("");
    flag([]);
    write("");
    set("");
    if (b.carried) return;
    Promise.all([packet(c, b), draft(key)])
      .then(async ([p, d]) => {
        if (!live) return;
        show(p);
        const incoming = inbound.current;
        if (incoming?.job === c.job && incoming?.index === index) {
          inbound.current = null;
          changeText(incoming.text);
          tip("已收到選取的回覆，請核對後匯入。");
          try {
            const res = await analyse(c, b, incoming.text);
            if (live) {
              preview(res);
              flag(res.missing);
            }
          } catch (e) {
            if (live) error(e.message);
          }
          if (live)
            requestAnimationFrame(() =>
              document
                .querySelector(".reply")
                ?.scrollIntoView({ block: "center" }),
            );
        } else set(d || "");
      })
      .catch((e) => error(e.message));
    return () => {
      live = false;
    };
  }, [key, setup, reply]);
  async function run(fn) {
    if (busy) return;
    wait(true);
    error("");
    tip("");
    try {
      await fn();
    } catch (e) {
      error(e.message);
    } finally {
      wait(false);
    }
  }
  async function connect() {
    if (!ext) {
      window.open(home, "_blank", "noopener,noreferrer");
      return;
    }
    const live = await caseById(c.id);
    check(
      live?.job === c.job && live.rev === c.rev,
      "工作已更新，請重新開啟。",
    );
    await chrome.storage.session.remove(["link", "bound", "reply"]);
    const owner = (await chrome.tabs.getCurrent())?.id;
    const tab = await chrome.tabs.create({ url: home, active: false });
    await chrome.storage.session.set({
      link: {
        owner,
        tab: tab.id,
        id: c.id,
        job: c.job,
        index,
        until: Date.now() + 30 * 60000,
      },
    });
    await chrome.tabs.update(tab.id, { active: true });
    tip(
      "Gemini 新分頁已開啟。請在該分頁再按工具列的特校課審通圖示，側欄才會開啟。",
    );
  }
  async function merge(human = false) {
    const updated = await api(
      "cases/" + c.id + (human ? "/manual" : "/merge"),
      { rev: c.rev, index, reason: manual, text },
    );
    await draft(key, "");
    if (ext) {
      const data: any = await chrome.storage.session.get("link");
      if (data.link?.job === c.job && data.link.index === index)
        await chrome.storage.session.remove(["link", "bound", "reply"]);
    }
    change(updated);
    close();
  }
  return (
    <Modal
      title={setup ? "準備 Gemini 自檢" : "Gemini 自檢 · " + c.job}
      wide
      close={() => {
        if (!busy) close();
      }}
    >
      {setup ? (
        <Setup
          c={c}
          ready={(x) => {
            change(x);
            const next = x.batches.findIndex((b) => !b.done);
            if (next < 0) {
              close();
              return;
            }
            idx(next);
            reset(false);
          }}
          stop={c.batches ? () => reset(false) : null}
        />
      ) : (
        <>
          <section>
            <div className="between">
              <Select
                label="審核批次"
                value={index}
                change={(v) => idx(+v)}
                options={c.batches.map((a, i) => ({
                  value: i,
                  label:
                    "第 " +
                    a.id +
                    " 批 · " +
                    a.pages.length +
                    " 頁 · " +
                    (a.done ? "已覆核回覆" : "待處理"),
                }))}
              />
              <button disabled={busy} onClick={() => reset(true)}>
                調整審查範圍
              </button>
            </div>
            <p className="batchtext">
              {b.pages.join("　")} · {b.visual ? "圖文版面" : "只查文字"}
              {b.manual && " · 已人手核實：" + b.manual}
            </p>
            {b.carried ? (
              <div className="safe">
                已沿用工作 {b.carried.job} 第 {b.carried.id}{" "}
                批的覆核記錄。如需重審，請調整審查範圍並取消沿用。
              </div>
            ) : pack ? (
              <>
                <h3>1　預覽送審內容</h3>
                <Packet pack={pack} />
                {portable ? (
                  <p>
                    核對選定文字後，複製指令並開啟
                    Gemini。請自行貼上指令、按需附加已下載的頁圖，再由你確認送出。
                  </p>
                ) : (
                  <p>
                    先核對內容，再開啟 Gemini
                    新對話。確認學校帳戶後，請按瀏覽器工具列的特校課審通圖示開啟側欄。附件及送出由你在
                    Gemini 確認。
                  </p>
                )}
                <div className="row flex">
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => run(connect)}
                  >
                    <ExternalLink />
                    開啟 Gemini 新分頁
                  </button>
                  <button
                    onClick={() =>
                      run(async () => {
                        await copyText(pack.text);
                        tip("已複製整批指令，請在核准的帳戶貼上。");
                      })
                    }
                  >
                    <Clipboard />
                    複製整批指令
                  </button>
                </div>
                <h3>2　取回本次回覆</h3>
                <small>
                  按 Gemini
                  回覆的「複製程式碼」或下方的複製圖示，將整份回覆貼到下方。系統會在本機整理格式。
                </small>
                <textarea
                  className="reply"
                  spellCheck={false}
                  disabled={busy}
                  value={text}
                  onChange={(e) => changeText(e.target.value)}
                  placeholder="貼上 Gemini 的完整回覆。內容只會在本機解析。"
                  rows={4}
                />
                <div className="row flex">
                  <button
                    disabled={!text.trim() || busy}
                    className="accent"
                    onClick={() =>
                      run(async () => {
                        const r = await analyse(c, b, text);
                        preview(r);
                        flag(r.missing);
                      })
                    }
                  >
                    核對並預覽
                  </button>
                  {c.demo && !b.visual && (
                    <button onClick={() => changeText(mockReply(c, b, pack))}>
                      載入示範回覆
                    </button>
                  )}
                  <button
                    className="link"
                    onClick={() =>
                      run(async () => {
                        await copyText(linePrompt(c.job, b.id, b.pages));
                        tip(
                          "已複製逐行修正指令。貼回同一個 Gemini 對話，複製新回覆的整段程式碼，再取代上方內容。",
                        );
                      })
                    }
                  >
                    複製逐行修正指令
                  </button>
                </div>
                {err && (
                  <div className="error" role="alert">
                    {err}
                  </div>
                )}
                {msg && <div className="safe">{msg}</div>}
                {result && (
                  <div className="previews">
                    <h3>
                      {result.added.length
                        ? result.added.length + " 則新建議"
                        : result.duplicates
                          ? "沒有新增建議"
                          : "本批未提出建議"}
                      {result.duplicates
                        ? " · 已略過 " + result.duplicates + " 則重複項"
                        : ""}
                    </h3>
                    {result.repairs.length > 0 && (
                      <div className="safe" role="status">
                        已在本機整理{result.repairs.join("、")}
                        。請對照原回覆核對建議數目和內容，再確認合併。
                      </div>
                    )}
                    {result.warnings.map((w, i) => (
                      <div key={i} className="warn">
                        {w}
                      </div>
                    ))}
                    {result.added.map((n, i) => (
                      <div className="previewnote" key={i}>
                        <small>
                          {n.anchor} · {n.severity} · {n.category}
                        </small>
                        {n.text}
                        {n.citation && <small>「{n.citation.quote}」</small>}
                      </div>
                    ))}
                    {missing.length > 0 && (
                      <p className="warn">
                        尚欠 {missing.join("、")}。可要求 Gemini
                        補發完整結果，或記錄人手補查，保留已回覆建議。
                      </p>
                    )}
                  </div>
                )}
                <details className="human">
                  <summary>記錄人手完成本批檢查</summary>
                  <p>
                    請核實本批所選頁面（{b.pages.join("、")}
                    ），於工作台人手新增需要的附註。若已有可用回覆，請先按「核對並預覽」。
                  </p>
                  <textarea
                    value={manual}
                    onChange={(e) => write(e.target.value)}
                    placeholder="記錄已覆核頁碼及檢查結果"
                    rows={2}
                  />
                  <button
                    disabled={
                      !manual.trim() || (!!text.trim() && !result) || busy
                    }
                    onClick={() => run(() => merge(true))}
                  >
                    確認人手覆核{result ? "並合併建議" : ""}
                  </button>
                </details>
              </>
            ) : (
              !err && <Spin />
            )}
            {!pack && err && <div className="error">{err}</div>}
          </section>
          <footer>
            <button onClick={close}>返回工作台</button>
            <button
              className="primary"
              disabled={busy || !!b.carried || !result || !!missing.length}
              onClick={() => run(() => merge())}
            >
              {busy && <Spin />}確認合併本批結果
            </button>
          </footer>
        </>
      )}
    </Modal>
  );
}

// Invoked only after a user click in the side panel. Operates on the empty editor, never reads the conversation.
function fillNewChat(expected: string, text: string) {
  if (
    location.href !== expected ||
    location.origin !== "https://gemini.google.com" ||
    !/^\/(?:u\/\d+\/)?app\/?$/.test(location.pathname) ||
    document.visibilityState !== "visible"
  )
    return "請返回已連接的 Gemini 新對話。";
  const candidates = [
    ...document.querySelectorAll<HTMLElement>(
      'rich-textarea [contenteditable="true"], .ql-editor[contenteditable="true"], [role=textbox][contenteditable=true], textarea[aria-label]',
    ),
  ].filter((x) => x.getClientRects().length && x.offsetWidth > 40);
  if (candidates.length !== 1) return "找不到唯一的輸入欄，請用複製指令。";
  const el = candidates[0],
    isInput = el instanceof HTMLTextAreaElement;
  const value = () => (isInput ? el.value : el.innerText);
  if (
    value().trim() ||
    el.querySelector("img,video,canvas") ||
    document.querySelector(
      "file-preview,attachment-preview,[data-test-id=uploaded-file]",
    )
  )
    return "已有草稿，請在空白新對話操作。";
  el.focus();
  if (isInput) {
    el.setRangeText(text, 0, 0, "end");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  } else {
    if (!document.execCommand("insertText", false, text))
      return "未能填入，請用複製指令。";
  }
  const compact = (s: string) => s.replace(/\s+/g, "");
  if (compact(value()) !== compact(text))
    return "指令可能不完整，請勿送出。請手動清空後改用複製指令。";
  return "";
}
export function SidePanel() {
  const [state, set] = useState<any>(),
    [msg, tip] = useState(""),
    [err, error] = useState(""),
    [text, write] = useState(""),
    [busy, wait] = useState(false);
  async function load() {
    const { link, bound }: any = await chrome.storage.session.get([
      "link",
      "bound",
    ]);
    if (!link || link.until < Date.now()) {
      set(null);
      return;
    }
    const c = await caseById(link.id),
      b = c?.batches?.[link.index];
    if (!b || b.carried || c.job !== link.job || c.status === "已完成") {
      set(null);
      return;
    }
    const pack = await packet(c, b);
    const latest: any = await chrome.storage.session.get("link");
    if (latest.link?.tab === link.tab && latest.link.job === link.job)
      set({ link, bound, c, b, pack });
  }
  useEffect(() => {
    const refresh = () => {
      set(undefined);
      tip("");
      error("");
      write("");
      load().catch((e) => error(e.message));
    };
    refresh();
    const onChange = (changes) => {
      if (changes.link || changes.bound) refresh();
    };
    chrome.storage.session.onChanged.addListener(onChange);
    return () => chrome.storage.session.onChanged.removeListener(onChange);
  }, []);
  async function act(func) {
    if (busy) return;
    wait(true);
    error("");
    tip("");
    try {
      await func();
    } catch (e) {
      error(e.message);
    } finally {
      wait(false);
    }
  }
  async function fill() {
    const { link, bound, c, pack } = state;
    const tab = (
      await chrome.tabs.query({ active: true, currentWindow: true })
    )[0];
    const live: any = await chrome.storage.session.get(["link", "bound"]);
    check(
      link.until > Date.now() &&
        bound?.until > Date.now() &&
        bound.tab === tab?.id &&
        link.tab === tab?.id &&
        live.link?.job === c.job &&
        live.link.index === link.index &&
        live.link.tab === tab?.id &&
        live.bound.url === tab.url,
      "請開啟從特校課審通連接的 Gemini 新對話，按工具列圖示重新授權。",
    );
    const latest = await caseById(c.id);
    check(
      latest?.job === c.job && latest.status !== "已完成",
      "工作已變更，請重新開啟。",
    );
    const res = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: fillNewChat,
      args: [bound.url, pack.text],
    });
    check(
      res[0]?.result === "",
      res[0]?.result || "連接失敗，請改用複製指令。",
    );
    tip(
      "已填入，尚未送出。請在 Gemini 核對" +
        (pack.images.length ? "並附加所有頁面圖後" : "後") +
        "按送出。",
    );
  }
  const { c, link, pack, b } = state || {};
  return (
    <div className="sideapp">
      <div className="row">
        <img width="38" src="/logo.svg" />
        <div className="grow">
          <h2>特校課審通</h2>
          <small>Gemini 教師自檢版</small>
        </div>
        <button
          className="icon"
          title="開啟工作台"
          onClick={() =>
            chrome.tabs.create({ url: chrome.runtime.getURL("index.html") })
          }
        >
          <PanelsTopLeft />
        </button>
      </div>
      {state === undefined && !err ? (
        <Spin />
      ) : state ? (
        <>
          <div className="sideintro">
            <small>
              {c.job} · 第 {b.id} 批
            </small>
            <h2>{c.title}</h2>
            <p>
              {c.subject} · {c.stage} · {c.group}
            </p>
            <b>{b.pages.join("　")}</b>
          </div>
          <h3>1　確認送審內容</h3>
          <Packet pack={pack} />
          <p>請確認目前是學校認可的帳戶。填入網頁時，內容已可能傳至 Gemini。</p>
          <button className="primary" disabled={busy} onClick={() => act(fill)}>
            <Sparkles />
            確認並填入 Gemini
          </button>
          <button
            className="alt"
            onClick={() =>
              act(async () => {
                await copyText(pack.text);
                tip("已複製，請貼到 Gemini。");
              })
            }
          >
            複製整批指令
          </button>
          <small>輔助模式 · 附件和送出由你在 Gemini 操作</small>
          <h3>2　交回特校課審通</h3>
          <p>
            按回覆的「複製程式碼」或下方的複製圖示，貼到下方。也可選取本次完整回覆，按右鍵「交回特校課審通」。
          </p>
          <textarea
            rows={4}
            value={text}
            onChange={(e) => write(e.target.value)}
            placeholder="貼上本批回覆"
          />
          <button
            className="accent"
            disabled={!text.trim() || busy}
            onClick={() =>
              act(async () => {
                const response = await chrome.runtime.sendMessage({
                  kind: "deliver",
                  job: c.job,
                  index: link.index,
                  text,
                });
                check(
                  response?.ok,
                  response?.error || "請返回工作台貼上回覆。",
                );
                write("");
                tip("請在工作台核對回覆。");
              })
            }
          >
            送回工作台 <ArrowRight />
          </button>
          <button
            className="alt"
            onClick={() =>
              chrome.storage.session.remove(["link", "reply", "bound"])
            }
          >
            解除連接
          </button>
        </>
      ) : (
        <div className="sideintro">
          <h2>先選擇審核工作</h2>
          <p>
            在工作台建立審核，按「Gemini 自檢」選擇批次，再按「開啟 Gemini
            及連接側欄」。
          </p>
          <button
            className="primary"
            onClick={() =>
              chrome.tabs.create({ url: chrome.runtime.getURL("index.html") })
            }
          >
            開啟工作台
          </button>
        </div>
      )}
      {msg && <div className="safe sticky">{msg}</div>}
      {err && <div className="error sticky">{err}</div>}
    </div>
  );
}
