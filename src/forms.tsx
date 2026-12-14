import { useState } from "react";
import {
  api,
  Modal,
  Select,
  Field,
  Doc,
  Source,
  Spin,
  Uploader,
  types,
} from "./ui";
import { X, Plus, BookOpen, Settings2, Search, ArrowRight } from "lucide-react";
function guess(name: string, subjects: string[]) {
  const title = name.replace(/\.(pdf|docx)$/i, "");
  const yr = title.match(/(?:^|[^0-9])(?:20)?(\d{2})[-_/]?(\d{2})(?![0-9])/);
  return {
    title,
    year:
      yr && (+yr[1] + 1) % 100 === +yr[2]
        ? "20" + yr[1] + "/" + yr[2]
        : undefined,
    subject:
      subjects.find((s) => title.includes(s)) ||
      subjects.find(
        (s) =>
          s.length > 1 && s.endsWith("科") && title.includes(s.slice(0, -1)),
      ),
    stage: title.match(/初小|高小|初中|高中|小學|中學|KS[1-4]/i)?.[0],
    group:
      title.match(/輕度|中度|重度|能力組[ABC]/)?.[0] ||
      { 輕: "輕度", 中: "中度", 重: "重度" }[
        title.match(/(?:^|_)([輕中重])_/)?.[1]
      ],
    unit: title.match(/單元[一二三四五六七八九十\d]+/)?.[0],
  };
}
const roles = [
  "課文",
  "習作 A",
  "習作 B",
  "習作",
  "答案",
  "其他教材",
  ...types.slice(0, 5),
];
function role(name: string) {
  return (
    roles
      .slice(0, 4)
      .find((r) =>
        name.toUpperCase().replace(/\s/g, "").includes(r.replace(" ", "")),
      ) ||
    roles.slice(4).find((r) => name.includes(r)) ||
    (/大綱/.test(name) ? "學習大綱" : "其他教材")
  );
}
export function NewCase({ home, year, close, done }: any) {
  const [form, set] = useState<any>({
    year,
    title: "",
    subject: "",
    stage: "",
    group: "",
    unit: "",
  });
  const [mode, setMode] = useState("quick");
  const [uploading, setUploading] = useState(false);
  const [view, preview] = useState<any>();
  const [holding, setHolding] = useState(false);
  const [files, list] = useState<any[]>([]),
    [refs, select] = useState<string[]>([]),
    [err, error] = useState(""),
    [busy, wait] = useState(false);
  const field = (
    k: string,
    label: string,
    options?: string[],
    placeholder?: string,
  ) => (
    <Field
      label={label}
      value={form[k]}
      list={options}
      placeholder={placeholder}
      change={(v: string) => set({ ...form, [k]: v })}
    />
  );
  async function add(newFiles: any[]) {
    for (const f of newFiles)
      if (f.layout?.missing.length) {
        const d = await api("files/" + f.id);
        f.missingTexts = f.layout.missing.map((i) => d.paras[i]);
      }
    if (!files.length) {
      const g = guess(newFiles[0].name, home.config.subjects);
      const update = Object.fromEntries(
        Object.entries(g).filter(
          ([k, v]) => v && (!form[k] || (k === "year" && form[k] === year)),
        ),
      );
      set((prev) => ({
        ...prev,
        ...Object.fromEntries(
          Object.entries(update).filter(([k]) => prev[k] === form[k]),
        ),
      }));
    }
    list((prev) => [
      ...prev,
      ...newFiles.map((f) => {
        const r = role(f.name);
        return { ...f, role: r, extra: types.includes(r) };
      }),
    ]);
  }
  const edit = (i: number, o: any) =>
    list(files.map((f, j) => (j === i ? { ...f, ...o } : f)));
  async function save() {
    error("");
    wait(true);
    try {
      const c = await api("cases", {
        ...form,
        refs,
        files: files.filter((f) => !f.extra),
        extra: files.filter((f) => f.extra),
      });
      done(c);
    } catch (e) {
      error(e.message);
    } finally {
      wait(false);
    }
  }
  const active = home.refs
    .filter((r: any) => r.active)
    .sort(
      (a, b) =>
        Number(b.subject === form.subject) - Number(a.subject === form.subject),
    );
  return (
    <Modal title="新增審核" close={close} wide>
      <section>
        <h3>
          教材文件 <small>每次上載可選不同方式</small>
        </h3>
        <div className="choices reviewModes">
          {[
            ["quick", "快速審核", "Word 近似預覽"],
            ["paired", "精準審核", "DOCX ＋ 同版 PDF"],
            ["pdf", "PDF 審核", "只輸出 PDF 註解"],
          ].map(([v, name, desc]) => (
            <button
              key={v}
              disabled={uploading}
              aria-pressed={mode === v}
              className={mode === v ? "selected" : ""}
              onClick={() => {
                setMode(v);
                setHolding(false);
              }}
            >
              <strong>
                {name}
                {v === "paired" && <em>推薦</em>}
              </strong>
              <small>{desc}</small>
            </button>
          ))}
        </div>
        {mode === "paired" ? (
          <p className="modeHint">
            用 Word 將原稿匯出為整份 PDF。每次加入一對，依 PDF
            預覽及選頁，最後下載附批註的 Word。兩份檔案在瀏覽器內核對。
          </p>
        ) : (
          <p className="modeHint">
            {mode === "pdf"
              ? "按 PDF 原頁審查。掃描頁將嘗試辨識文字，請對照原圖。"
              : "每份獨立處理，可混合加入 PDF。多表格、圖片或文字方塊的 Word 建議用精準審核。"}
          </p>
        )}
        <Uploader
          key={mode}
          config={home.config}
          add={add}
          mode={mode}
          onBusy={setUploading}
          onHeld={setHolding}
        />
        {view && (
          <Source
            file={view}
            page={view.start || 0}
            close={() => preview(null)}
          />
        )}
        {files.map((f, i) => (
          <div key={f.id} className="reviewFile">
            <div className="fileline">
              <Doc ext={f.ext} />
              <div className="grow wrap">
                {f.name}
                <small>
                  {f.paired
                    ? "精準審核 · " + f.paired.name
                    : f.ext === "pdf"
                      ? "PDF 審核"
                      : "快速審核"}{" "}
                  · {f.count} 頁
                </small>
                {f.ocr && <small>掃描頁已辨識，請核實原文</small>}
                {f.blank && <small>部分頁面未能辨識文字</small>}
              </div>
              <Select
                value={f.role}
                change={(role) =>
                  edit(i, { role, extra: types.includes(role) })
                }
                options={roles}
              />
              <Select
                value={f.extra ? "僅供參考" : "受審文件"}
                change={(v) => edit(i, { extra: v === "僅供參考" })}
                options={["受審文件", "僅供參考"]}
              />
              <button
                className="icon"
                disabled={uploading}
                aria-label="移除文件"
                onClick={() => list(files.filter((a) => a !== f))}
              >
                <X />
              </button>
            </div>
            {f.layout && (
              <div className="fileAudit">
                <div className="between">
                  <small>
                    {f.paired && <>文字相似度約 {f.layout.similarity}%　·　</>}
                    已讀取 {f.layout.boxes} 個文字方塊　·　{f.layout.mapped} /{" "}
                    {f.layout.lines} 行有 Word 定位
                  </small>
                  <button className="link" onClick={() => preview(f)}>
                    查看預覽
                  </button>
                </div>
                {f.layout.failed > 0 && (
                  <div className="warn">
                    部分圖片未能裁剪，請用同版 PDF 核對。
                  </div>
                )}
                {f.layout.missing.length > 0 && (
                  <details className="choosePages auditBoxes">
                    <summary>
                      核對 {f.layout.missing.length} 個未能完整配對的文字方塊 ·
                      已指定{" "}
                      {Object.values(f.assign || {}).filter(Boolean).length} 個
                    </summary>
                    <div>
                      請對照預覽，僅為確實缺漏的文字選擇頁碼。補入的文字只跟隨該頁送審。若只是符號或斷行差異，可留空。
                    </div>
                    {f.layout.missing.map((idx, j) => (
                      <div className="auditBox" key={idx}>
                        <span>
                          {f.missingTexts[j]}
                          {f.layout.hints[idx] && (
                            <button
                              className="link"
                              onClick={() =>
                                preview({
                                  ...f,
                                  start: f.layout.hints[idx] - 1,
                                })
                              }
                            >
                              核對可能位置 · 第 {f.layout.hints[idx]} 頁
                            </button>
                          )}
                        </span>
                        <Select
                          label={"文字方塊 " + (j + 1) + " 所屬頁碼"}
                          value={f.assign?.[idx] || ""}
                          options={[
                            { value: "", label: "不補入" },
                            ...Array.from({ length: f.count }, (_, p) => ({
                              value: String(p + 1),
                              label: "第 " + (p + 1) + " 頁",
                            })),
                          ]}
                          change={(v) =>
                            edit(i, {
                              assign: { ...f.assign, [idx]: v },
                              confirmed: false,
                            })
                          }
                        />
                      </div>
                    ))}
                  </details>
                )}
                {f.paired && (
                  <>
                    <small>
                      文字相似度只供比對，無法核實圖片或所有版本差異。請核對頁數、題目及圖像。
                    </small>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={!!f.confirmed}
                        onChange={(e) =>
                          edit(i, { confirmed: e.target.checked })
                        }
                      />
                      我確認 PDF 由這份 Word 原稿完整匯出
                    </label>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
        {files.some(
          (f, i) =>
            !f.extra &&
            files.some((b, j) => j < i && !b.extra && b.role === f.role),
        ) && (
          <p className="warn">
            同類教材有多份，請核對是否為不同版本，移除重複文件。
          </p>
        )}
        <h3>審核資料</h3>
        <div className="fields">
          <div className="span2">
            {field("title", "審核名稱", null, "例如 光與影・習作 A")}
          </div>
          {field("year", "學年")}
          {field("subject", "科目", home.config.subjects)}
          {field("stage", "學習階段", ["初小", "高小", "初中", "高中"])}
          {field("group", "能力組別", ["輕度", "中度", "重度", "全組"])}
          {field("unit", "單元", null, "例如 單元一")}
        </div>
        <h3>
          審核依據 <small>從科組資料庫選取，或上載文件標為「僅供參考」</small>
        </h3>
        {active.map((r) => (
          <label key={r.id} className="check">
            <input
              type="checkbox"
              checked={refs.includes(r.id)}
              onChange={() =>
                select(
                  refs.includes(r.id)
                    ? refs.filter((id) => id !== r.id)
                    : [...refs, r.id],
                )
              }
            />
            {r.name}{" "}
            <small>
              {r.subject} · {r.year} · {r.version}
            </small>
          </label>
        ))}
        {!active.length && <p>暫無已啟用的參考文件。</p>}
        {err && <p className="error">{err}</p>}
      </section>
      <footer>
        <button onClick={close}>取消</button>
        <button
          className="primary"
          disabled={
            busy ||
            uploading ||
            holding ||
            files.some((f) => f.paired && !f.confirmed)
          }
          onClick={save}
        >
          {busy && <Spin />}建立並預覽 <ArrowRight />
        </button>
      </footer>
    </Modal>
  );
}
function RefForm({ home, year, close, done, item }: any) {
  const [f, set] = useState(item),
    [form, edit] = useState(
      item || {
        year,
        subject: "全校",
        type: types[0],
        version: "1.0",
        criteria: "",
      },
    ),
    [err, error] = useState("");
  async function add([file]) {
    const data = await api("files/" + file.id);
    const criteria = data.pages
      .flatMap((p, i) =>
        p.lines
          .filter((l) => /須|應|宜|不得|不可|必需|要求/.test(l.t))
          .map((l) => "第 " + (i + 1) + " 頁　" + l.t),
      )
      .slice(0, 70)
      .join("\n");
    set(file);
    edit({ ...form, criteria });
  }
  async function save() {
    try {
      if (!f) throw Error("請先上載參考文件。");
      await api(
        item ? "refs/" + item.id : "refs",
        { ...f, ...form, id: f.id },
        item ? "PATCH" : "POST",
      );
      done();
    } catch (e) {
      error(e.message);
    }
  }
  return (
    <Modal title={item ? "修訂審核準則" : "新增參考文件"} close={close}>
      <section>
        {!item && <Uploader single config={home.config} add={add} />}
        {f && (
          <p className="row">
            <Doc ext={f.ext} />
            {f.name}
          </p>
        )}
        <div className="fields two">
          {!item && (
            <>
              <Field
                label="學年"
                value={form.year}
                change={(year) => edit({ ...form, year })}
              />
              <Field
                label="科目"
                value={form.subject}
                change={(subject) => edit({ ...form, subject })}
                list={[...new Set(["全校", ...home.config.subjects])]}
              />
              <label>
                文件類別
                <Select
                  value={form.type}
                  change={(type) => edit({ ...form, type })}
                  options={types}
                />
              </label>
            </>
          )}
          <Field
            label="版本"
            value={form.version}
            change={(version) => edit({ ...form, version })}
          />
        </div>
        <label>
          審核準則 <small>按關鍵詞擷取候選條文，請核實並補充。</small>
          <textarea
            rows={6}
            value={form.criteria}
            onChange={(e) => edit({ ...form, criteria: e.target.value })}
          />
        </label>
        {err && <p className="error">{err}</p>}
      </section>
      <footer>
        <button onClick={close}>取消</button>
        <button onClick={save} className="primary">
          儲存準則
        </button>
      </footer>
    </Modal>
  );
}
export function Library({ home, year, refresh }: any) {
  const [edit, set] = useState<any>(),
    [view, open] = useState<any>(),
    [q, search] = useState("");
  const refs = home.refs.filter(
    (r) => r.year === year && (r.name + r.subject + r.type).includes(q),
  );
  return (
    <>
      <div className="between">
        <h1>科組資料庫</h1>
        <button className="primary" onClick={() => set(true)}>
          <Plus />
          新增參考文件
        </button>
      </div>
      <p>按學年管理文件及準則。已建立的審核會保留當時採用的版本。</p>
      <div className="panel">
        <div className="tools">
          <h2>參考文件</h2>
          <div className="search">
            <Search />
            <input
              placeholder="搜尋科目或文件"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </div>
        </div>
        {refs.map((r) => (
          <div className="librow" key={r.id}>
            <Doc ext={r.ext} />
            <div className="grow">
              <button className="link" onClick={() => open(r)}>
                {r.name}
              </button>
              <small>
                {r.subject}　·　{r.type}　·　版本 {r.version}
              </small>
            </div>
            <button onClick={() => set(r)}>
              <Settings2 />
              審核準則
            </button>
            <button
              className={r.active ? "switch on" : "switch"}
              onClick={async () => {
                await api("refs/" + r.id, { active: !r.active }, "PATCH");
                refresh();
              }}
            >
              {r.active ? "已啟用" : "已停用"}
            </button>
          </div>
        ))}
        {!refs.length && (
          <div className="empty">
            <BookOpen />
            此學年暫無相符的參考文件
          </div>
        )}
      </div>
      {edit && (
        <RefForm
          home={home}
          year={year}
          item={edit === true ? null : edit}
          close={() => set(null)}
          done={() => {
            set(null);
            refresh();
          }}
        />
      )}
      {view && <Source file={view} close={() => open(null)} />}
    </>
  );
}
