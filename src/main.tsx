import { allKeys, scopeNotes } from "./scope";
import { useState, useEffect, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import mitLicense from "../LICENSE?raw";
import {
  LayoutDashboard,
  FolderOpen,
  ChartColumn,
  Settings,
  PanelLeft,
  CalendarDays,
  CircleHelp,
  Plus,
  ClipboardList,
  Clock3,
  ScanText,
  CircleCheck,
  ChevronRight,
  ChevronLeft,
  Search,
  SlidersHorizontal,
  Ellipsis,
  FileSearch,
  Trash2,
  LibraryBig,
  Cloud,
  HardDrive,
} from "lucide-react";
import { api, Case, Doc, Modal, Select, Status, Spin, statuses } from "./ui";
import { NewCase, Library } from "./forms";
import { ReviewPreferences } from "./review-preferences";
const Workspace = lazy(() =>
  import("./workspace").then((m) => ({ default: m.Workspace })),
);
import "./style.css";
import "./teacher.css";
import { SidePanel } from "./gemini";
import {
  example,
  clearData,
  cleanTemp,
  backup,
  restore,
  caseById,
} from "./store";
const copyright = mitLicense.match(/^Copyright \(c\) (.+)$/m)?.[1];
const nav = ["工作總覽", "審核記錄", "科組資料庫", "審核統計", "系統設定"];
const icons = [LayoutDashboard, FolderOpen, LibraryBig, ChartColumn, Settings];
const cards = [ClipboardList, ScanText, Clock3, CircleCheck];
const date = (s: string) => s.substring(0, 10).replaceAll("-", "/");
function Board({ cases, open, add, refresh, full, go }: any) {
  const [search, q] = useState(""),
    [filter, set] = useState("全部狀態"),
    [page, num] = useState(0),
    [menu, more] = useState(""),
    [subject, sub] = useState("全部科目"),
    [stage, st] = useState("全部階段"),
    [group, g] = useState("全部組別");
  const options = (key: string, label: string) => [
    label,
    ...new Set(cases.map((c) => c[key])),
  ];
  const data = cases.filter(
    (c) =>
      (filter === "全部狀態" || c.status === filter) &&
      (subject === "全部科目" || c.subject === subject) &&
      (stage === "全部階段" || c.stage === stage) &&
      (group === "全部組別" || c.group === group) &&
      [
        c.title,
        c.subject,
        c.stage,
        c.unit,
        c.group,
        ...c.files.map((f) => f.name),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const n = full ? 10 : 5,
    pages = Math.ceil(data.length / n),
    p = Math.min(page, Math.max(0, pages - 1));
  function status(s) {
    set(s);
    num(0);
  }
  const button = (
    <button className="primary" onClick={add}>
      <Plus />
      新增審核
    </button>
  );
  return (
    <>
      {full ? (
        <div className="between">
          <h1>審核記錄</h1>
          {button}
        </div>
      ) : (
        <>
          <div className="hero">
            <div>
              <h1>教材自檢總覽</h1>
              <p>用 Gemini 核對教材，自行覆核及輸出附註。</p>
              <div className="row">
                {button}
                <StartDemo open={open} />
              </div>
            </div>
          </div>
          <div className="cards">
            {statuses.map((s, i) => {
              const Icon = cards[i];
              return (
                <button
                  key={s}
                  className={"card color" + i + (filter === s ? " chosen" : "")}
                  onClick={() => status(filter === s ? "全部狀態" : s)}
                >
                  <div className="tile">
                    <Icon />
                  </div>
                  <div>
                    {s}
                    <strong>
                      {cases.filter((c) => c.status === s).length}
                    </strong>
                  </div>
                  <ChevronRight size={17} />
                </button>
              );
            })}
          </div>
        </>
      )}
      <div className="panel tablepanel">
        <div className="tools">
          <h2>{full ? "全部記錄" : "最近審核"}</h2>
          <div className="row controls">
            <div className="search">
              <Search />
              <input
                value={search}
                onChange={(e) => {
                  q(e.target.value);
                  num(0);
                }}
                placeholder="搜尋教材或科目"
              />
            </div>
            <Select
              icon={<SlidersHorizontal />}
              value={filter}
              change={status}
              options={["全部狀態", ...statuses]}
            />
          </div>
        </div>
        {full && (
          <div className="filters">
            {[
              ["subject", "全部科目", subject, sub],
              ["stage", "全部階段", stage, st],
              ["group", "全部組別", group, g],
            ].map(([key, l, v, fn]: any) => (
              <Select
                key={key}
                options={options(key, l)}
                value={v}
                change={(s) => {
                  fn(s);
                  num(0);
                }}
              />
            ))}
          </div>
        )}
        <div
          className="tablewrap"
          style={{ minHeight: menu && data.length === 1 ? 195 : undefined }}
        >
          <table>
            <thead>
              <tr>
                {[
                  "教材名稱",
                  "科目",
                  "學習階段",
                  "審核狀態",
                  "最後更新",
                  "",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.slice(p * n, p * n + n).map((c: Case, i: number) => (
                <tr key={c.id} onClick={() => open(c)}>
                  <td>
                    <div className="row">
                      <Doc ext={c.files[0].ext} />
                      <button className="titlelink" title={c.title}>
                        {c.title}
                      </button>
                    </div>
                  </td>
                  <td>{c.subject}</td>
                  <td>
                    {c.stage}
                    <span className="sep"> · </span>
                    {c.group}
                  </td>
                  <td>
                    <Status value={c.status} />
                    {c.scope && c.scope.length < allKeys(c).length && (
                      <small className="scope-label">
                        局部審查 · {c.scope.length}/{allKeys(c).length} 頁
                      </small>
                    )}
                  </td>
                  <td className="date">{date(c.updated)}</td>
                  <td className="actions">
                    <button
                      aria-label="更多選項"
                      className="icon"
                      onClick={(e) => {
                        e.stopPropagation();
                        more(c.id === menu ? "" : c.id);
                      }}
                    >
                      <Ellipsis />
                    </button>
                    {menu === c.id && (
                      <>
                        <div
                          className="catch"
                          onClick={(e) => {
                            e.stopPropagation();
                            more("");
                          }}
                        />
                        <div className={"popup " + (i >= 3 ? "above" : "")}>
                          <button>
                            <FileSearch />
                            查看審核
                          </button>
                          <button
                            className="danger"
                            onClick={async (e) => {
                              e.stopPropagation();
                              more("");
                              if (
                                confirm(
                                  "確定刪除「" +
                                    c.title +
                                    "」及其所有正式版本？此操作無法還原。",
                                )
                              ) {
                                await api("cases/" + c.id, undefined, "DELETE");
                                refresh();
                              }
                            }}
                          >
                            <Trash2 />
                            刪除記錄
                          </button>
                        </div>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!data.length && (
          <div className="empty">
            <FileSearch />
            {cases.length
              ? "找不到符合條件的審核記錄"
              : "從「新增審核」選取教材，或先體驗示範。"}
          </div>
        )}
        <div className="pager">
          <span>共 {data.length} 項記錄</span>
          {!full ? (
            <button className="link" onClick={go}>
              查看全部記錄 <ChevronRight />
            </button>
          ) : (
            <div className="row">
              <button className="icon" disabled={!p} onClick={() => num(p - 1)}>
                <ChevronLeft />
              </button>
              {p + 1} / {pages || 1}
              <button
                className="icon"
                disabled={p + 1 >= pages}
                onClick={() => num(p + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
function Stats({ cases }: any) {
  const [s, set] = useState("全部科目");
  const list = cases.filter((c) => s === "全部科目" || c.subject === s);
  const notes = list.flatMap((c) =>
    scopeNotes(c).filter((n) => n.state === "kept"),
  );
  function chart(arr: string[]) {
    const entries = Array.from(new Set(arr))
      .map((k) => [k, arr.filter((a) => a === k).length] as const)
      .sort((a, b) => b[1] - a[1]);
    return entries.length ? (
      entries.map(([k, v]) => (
        <div key={k} className="bar">
          <span>{k}</span>
          <div>
            <b style={{ width: (v * 100) / entries[0][1] + "%" }} />
          </div>
          {v}
        </div>
      ))
    ) : (
      <p>暫無統計資料</p>
    );
  }
  return (
    <>
      <div className="between">
        <h1>審核統計</h1>
        <Select
          value={s}
          change={set}
          options={["全部科目", ...new Set(cases.map((c) => c.subject))]}
        />
      </div>
      <p>
        共 {list.length} 項審核，已保留 {notes.length}{" "}
        則附註。示範記錄會計入統計。
      </p>
      <div className="stats">
        <div className="panel">
          <h2>審核進度</h2>
          {chart(list.map((c) => c.status))}
        </div>
        <div className="panel">
          <h2>常見修訂類別</h2>
          {chart(notes.map((n) => n.category))}
        </div>
      </div>
    </>
  );
}
const portable = import.meta.env.MODE === "portable";
function SettingsPage({ home, refresh }: any) {
  const [msg, tip] = useState(""),
    [busy, wait] = useState(false),
    [size, total] = useState("");
  async function usage() {
    const s = await navigator.storage.estimate();
    total(
      (s.usage / 1048576).toFixed(1) +
        " MB / " +
        (s.quota / 1073741824).toFixed(1) +
        " GB",
    );
  }
  useEffect(() => {
    usage();
  }, []);
  async function run(fn) {
    wait(true);
    tip("");
    try {
      await fn();
      await usage();
      await refresh();
      tip("操作完成。");
    } catch (e) {
      tip(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <h1>設定及備份</h1>
      <p>
        {portable
          ? "特校課審通 Local v0.1.1　｜　此瀏覽器設定檔專用"
          : "特校課審通 · 教師自檢版 1.4.3　｜　此瀏覽器設定檔專用"}
      </p>
      <details className="licenseNotice">
        <summary>© {copyright} · MIT 授權（查看全文）</summary>
        <pre>{mitLicense}</pre>
      </details>
      <ReviewPreferences config={home.config} refresh={refresh} busy={busy} />
      <div className="panel settings">
        <h2>
          <Cloud />
          Gemini 網頁 · {portable ? "手動送審" : "輔助模式"}
        </h2>
        {portable ? (
          <p>
            在本機核對並複製所選指令。由你到 Gemini
            網頁貼上指令、按需附上頁圖、送出及複製完整回覆，再貼回工作台。
          </p>
        ) : (
          <p>
            在工作台開啟
            Gemini，確認使用獲准的帳戶，按擴充功能圖示啟動側欄。確認填入後，由你核對附件並送出。選取完整回覆，按右鍵「交回特校課審通」。若學校或平台不允許直接填入，可用複製及貼上。毋須
            API 金鑰。
          </p>
        )}
        <h2>
          <HardDrive />
          資料儲存 <small>{size}</small>
        </h2>
        {portable ? (
          <p>
            資料存於這個瀏覽器的本機工作區。清除 127.0.0.1:18742
            的網站資料、換瀏覽器或換電腦前，請下載完整備份。備份 ZIP
            未加密，請妥善保管。在空白工作區還原。
          </p>
        ) : (
          <p>
            原檔、預覽、回覆草稿及正式版本只保存在這個瀏覽器。移除擴充功能或清除設定檔可能會失去記錄。請先備份，並妥善保護包含教材的未加密
            ZIP 檔。只還原自己製作的備份，還原前工作區須為空白。
          </p>
        )}
        <div className="row flex">
          <button
            disabled={busy}
            className="primary"
            onClick={() => run(backup)}
          >
            下載完整備份
          </button>
          <button
            disabled={busy}
            onClick={() => document.getElementById("restore").click()}
          >
            還原備份
          </button>
          <input
            id="restore"
            hidden
            type="file"
            accept=".zip"
            onChange={(e) => {
              const f = e.target.files[0];
              e.target.value = "";
              if (f) run(() => restore(f));
            }}
          />
          {home.cases.some((c) => c.demo) && (
            <button
              disabled={busy}
              onClick={() => {
                if (confirm("刪除本瀏覽器的示範記錄？"))
                  run(async () => {
                    for (const c of home.cases.filter((c) => c.demo))
                      await api("cases/" + c.id, undefined, "DELETE");
                  });
              }}
            >
              移除示範
            </button>
          )}
          <button
            disabled={busy}
            className="danger"
            onClick={() => {
              if (
                prompt(
                  "此操作將移除所有教材、資料庫及正式版本。請先備份，輸入「清除」確認。",
                ) === "清除"
              )
                run(clearData);
            }}
          >
            清除工作區
          </button>
        </div>
        {busy ? <Spin /> : <p>{msg}</p>}
      </div>
    </>
  );
}
function StartDemo({ open }) {
  const [busy, set] = useState(false);
  return (
    <button
      className="demobtn"
      disabled={busy}
      onClick={async () => {
        set(true);
        try {
          open(await example());
        } catch (e) {
          alert(e.message);
        } finally {
          set(false);
        }
      }}
    >
      {busy ? <Spin /> : <FileSearch />}體驗示範教材
    </button>
  );
}
function App() {
  const [home, load] = useState<any>(),
    [page, set] = useState(0),
    [year, yr] = useState(""),
    [modal, show] = useState(""),
    [item, choose] = useState<Case>(),
    [compact, toggle] = useState(false),
    [err, error] = useState("");
  async function refresh() {
    try {
      const h = await api("home");
      load(h);
      yr((y) => y || h.year);
    } catch (e) {
      error(e.message);
    }
  }
  useEffect(() => {
    cleanTemp().catch(() => {});
    const id = new URLSearchParams(location.search).get("case");
    if (id)
      caseById(id).then((c) => {
        if (c) choose(c);
      });
    refresh();
  }, []);
  if (!home) return <div className="empty">{err || <Spin />}</div>;
  function go(i) {
    set(i);
    choose(null);
    refresh();
    if (innerWidth < 900) toggle(false);
  }
  const cases = home.cases.filter((c) => c.year === year);
  const years = [
    ...new Set([
      home.year,
      ...home.cases.map((c) => c.year),
      ...home.refs.map((r) => r.year),
      year,
    ]),
  ];
  const button = (i: number) => {
    const Icon = icons[i];
    return (
      <button
        key={i}
        onClick={() => go(i)}
        className={!item && page === i ? "active" : ""}
      >
        <Icon />
        {nav[i]}
      </button>
    );
  };
  if (item)
    return (
      <Suspense
        fallback={
          <div className="empty">
            <Spin />
            載入工作台
          </div>
        }
      >
        <Workspace initial={item} config={home.config} exit={() => go(page)} />
      </Suspense>
    );
  return (
    <div className={"app " + (compact ? "compact" : "")}>
      <aside>
        <div className="brand">
          <img src="/logo.svg" />
          <div>
            特校課審通
            <small>{portable ? "Local v0.1.1" : "Gemini 教師自檢版"}</small>
          </div>
        </div>
        <nav>{[0, 1, 2, 3].map(button)}</nav>
        <div className="bottom">
          {button(4)}
          <div className="profile">
            <div>師</div>
            <span>
              教師工作區<small>瀏覽器儲存</small>
            </span>
          </div>
        </div>
      </aside>
      {compact && <div className="mobilecover" onClick={() => toggle(false)} />}
      <main>
        <header className="top">
          <div className="row">
            <button
              className="icon"
              aria-label="切換選單"
              onClick={() => toggle(!compact)}
            >
              <PanelLeft />
            </button>
            <i /> <span>教師自檢工作台</span>
          </div>
          <div className="row">
            <Select
              className="year"
              icon={<CalendarDays />}
              value={year}
              change={yr}
              options={years.map((v) => ({ label: v + " 學年", value: v }))}
            />
            <i />
            <button
              className="icon"
              title="使用說明"
              onClick={() => show("help")}
            >
              <CircleHelp />
            </button>
          </div>
        </header>
        <div className="content">
          {page < 2 ? (
            <Board
              key={page + year}
              cases={cases}
              open={choose}
              add={() => show("new")}
              refresh={refresh}
              full={page === 1}
              go={() => go(1)}
            />
          ) : page === 2 ? (
            <Library {...{ year, home, refresh }} />
          ) : page === 3 ? (
            <Stats cases={cases} />
          ) : (
            <SettingsPage {...{ home, refresh }} config={home.config} />
          )}
          {home.cases.some((c) => c.demo) && page < 2 && (
            <div className="trial">
              含示範記錄 · 可於
              <button className="link" onClick={() => go(4)}>
                系統設定
              </button>
              清除
            </div>
          )}
        </div>
      </main>
      {modal === "new" && (
        <NewCase
          {...{ home, year }}
          close={() => show("")}
          done={(c) => {
            show("");
            yr(c.year);
            choose(c);
          }}
        />
      )}
      {modal === "help" && (
        <Modal title="使用說明" close={() => show("")}>
          <section className="help">
            <h3>1　建立科組資料庫</h3>
            <p>
              上載學校指引、科組教師手冊和學習大綱。檢查系統提取的準則，註明版本。
            </p>
            <h3>2　新增審核</h3>
            <p>
              可選取同一單元的多份教材，確認科目、學習階段和能力組別，再選擇參考文件。
            </p>
            <p>
              快速審核會重新排版 Word。精準審核請同時選取 DOCX 和以 Word
              匯出的同版
              PDF，核對未配對的文字方塊、指定補入頁碼，再確認版本。選頁按 PDF
              順序（包括封面），下載為 Word。PDF 審核則下載 PDF。
            </p>
            <h3>3　覆核建議</h3>
            {portable ? (
              <p>
                按「Gemini 自檢」，選取受審頁和參考頁，預覽及複製指令。在 Gemini
                手動貼上指令、按需附加頁圖，由你確認並送出。把完整回覆貼回工作台。示範教材可離線載入示範回覆。
              </p>
            ) : (
              <p>
                按「Gemini 自檢」，預設審查全部頁面。可逐份輸入頁碼，例如 2-5,
                8，或展開勾選。留空可略過文件。選取參考頁並預覽內容。開啟 Gemini
                後按特校課審通的擴充功能圖示，確認填入、親自送出，選取回覆按右鍵交回。也可手動貼上。示範教材可直接載入示範回覆。核對後合併各批結果，再逐項保留、修改或刪除。
              </p>
            )}
            <h3>4　確認定稿</h3>
            <p>
              已開始的工作可在「Gemini
              自檢」按「調整審查範圍」，選擇「只選已完成頁」並套用。完成所選頁面的批次及建議覆核後，請核對定稿預覽中的已審和未審頁碼。Word
              與 PDF 會保留原格式，新增原生批註或註解。
            </p>
          </section>
        </Modal>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(
  !portable && new URLSearchParams(location.search).has("panel") ? (
    <SidePanel />
  ) : (
    <App />
  ),
);
