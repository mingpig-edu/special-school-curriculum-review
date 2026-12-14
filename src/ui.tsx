import { useState, useRef, useEffect } from "react";
import {
  X,
  ChevronDown,
  CloudUpload,
  LoaderCircle,
  FilePlus2,
} from "lucide-react";
export type Case = {
  id: string;
  title: string;
  year: string;
  subject: string;
  stage: string;
  group: string;
  unit: string;
  files: any[];
  refs: any[];
  notes: any[];
  versions: any[];
  status: string;
  updated: string;
  rev: number;
  mode: string;
  demo?: boolean;
  job?: string;
  batches?: any[];
  scope?: string[];
};
export const statuses = ["待審核", "審核中", "待確認", "已完成"];
export const types = [
  "全校課程指引",
  "科組教師手冊",
  "學習大綱",
  "進度表",
  "指定參考文件",
  "答案",
  "自訂審核準則",
];
import { api, fileById } from "./store";
export { api };
export function Modal({ title, close, children, wide = false }: any) {
  return (
    <div
      className="shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        className={"modal " + (wide ? "wide" : "")}
        role="dialog"
        aria-label={title}
      >
        <header>
          <h2>{title}</h2>
          <button className="icon" aria-label="關閉" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
export function Select({
  value,
  change,
  options,
  label,
  icon,
  className = "",
}: any) {
  return (
    <div className={"select " + className}>
      {icon}
      <select
        aria-label={label}
        value={value}
        onChange={(e) => change(e.target.value)}
      >
        {options.map((o: any) => (
          <option key={o.value ?? o} value={o.value ?? o}>
            {o.label ?? o}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </div>
  );
}
export function Field({ label, value, change, list, placeholder }: any) {
  return (
    <label>
      {label}
      <input
        placeholder={placeholder}
        list={list ? label : undefined}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      {list && (
        <datalist id={label}>
          {list.map((v: string) => (
            <option key={v}>{v}</option>
          ))}
        </datalist>
      )}
    </label>
  );
}
export function Status({ value }: any) {
  return (
    <span className={"badge color" + statuses.indexOf(value)}>
      <b />
      {value}
    </span>
  );
}
export function Doc({ ext }: any) {
  return (
    <span className={"doc " + ext}>
      <i />
      <b>{ext === "pdf" ? "PDF" : "W"}</b>
    </span>
  );
}
export function Source({ file, page = 0, close }: any) {
  const [i, go] = useState(page),
    [f, set] = useState<any>();
  useEffect(() => {
    fileById(file.id).then(set);
  }, [file.id]);
  return (
    <Modal title={file.name} close={close} wide>
      <section>{f ? <PageImage image={f.pages[i].image} /> : <Spin />}</section>
      <footer>
        <button disabled={!i} onClick={() => go(i - 1)}>
          上一頁
        </button>
        第 {i + 1} / {f?.count} 頁
        <button disabled={!f || i + 1 >= f.count} onClick={() => go(i + 1)}>
          下一頁
        </button>
      </footer>
    </Modal>
  );
}
export function PageImage({ image }: any) {
  const [url, set] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(image);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [image]);
  return url ? (
    <img draggable={false} src={url} className="pageimg" alt="教材原頁" />
  ) : null;
}
export function Spin() {
  return <LoaderCircle className="spin" size={18} />;
}
export function Uploader({
  config,
  add,
  single = false,
  mode = "mixed",
  onBusy,
  onHeld,
}: any) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, set] = useState(false),
    [err, error] = useState("");
  const [held, hold] = useState<File>();
  async function upload(files?: File[]) {
    onBusy?.(true);
    set(true);
    error("");
    try {
      if (!files?.length) return;
      if (mode === "paired") {
        if (files.length === 1 && !held) {
          if (!/\.(pdf|docx)$/i.test(files[0].name))
            throw Error("請選擇 Word 或 PDF 文件。");
          hold(files[0]);
          onHeld?.(true);
          return;
        }
        const both = files.length === 1 ? [held, ...files] : files;
        const word = both.find((f) => /\.docx$/i.test(f.name)),
          pdf = both.find((f) => /\.pdf$/i.test(f.name));
        if (both.length !== 2 || !word || !pdf)
          throw Error("每次請選取同一份教材的 DOCX 及 PDF 各一份。");
        const data = new FormData();
        data.append("file", word);
        data.append("preview", pdf);
        await add([await api("upload", data)]);
        hold(undefined);
        onHeld?.(false);
        return;
      }
      if (mode === "pdf" && files.some((f) => !/\.pdf$/i.test(f.name)))
        throw Error("PDF 審核只接受 PDF。");
      if (
        mode === "quick" &&
        files.some(
          (f) =>
            /\.docx$/i.test(f.name) &&
            files.some(
              (g) =>
                g.name.toLowerCase() ===
                f.name.replace(/\.docx$/i, ".pdf").toLowerCase(),
            ),
        )
      )
        throw Error("同名 DOCX 及 PDF 請切換至「精準審核」一起上載。");
      if (single && files.length > 1) throw Error("請每次選擇一份參考文件。");
      const result = [];
      for (const f of files) {
        const data = new FormData();
        data.append("file", f);
        result.push(await api("upload", data));
      }
      if (result.length) await add(result);
    } catch (e) {
      error(e.message);
    } finally {
      set(false);
      onBusy?.(false);
    }
  }
  return (
    <>
      <input
        type="file"
        hidden
        accept={mode === "pdf" ? ".pdf" : ".pdf,.docx"}
        multiple={!single}
        ref={input}
        onChange={(e) => {
          upload(Array.from(e.target.files));
          e.target.value = "";
        }}
      />
      <div
        className="upload"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!busy) upload(Array.from(e.dataTransfer.files));
        }}
      >
        {busy ? (
          <>
            <Spin />
            正在處理文件及頁面…
          </>
        ) : (
          <>
            <CloudUpload size={26} />
            <div>
              {mode === "paired"
                ? held
                  ? /\.pdf$/i.test(held.name)
                    ? "請再選取 DOCX 原稿"
                    : "請再選取同版 PDF"
                  : "同時選取 DOCX 和 PDF，或逐份加入"
                : mode === "pdf"
                  ? "拖放 PDF 至此"
                  : "拖放 DOCX 或 PDF 至此"}
              <small>每份上限 30 MB、120 頁</small>
            </div>
            <button onClick={() => input.current.click()}>
              <FilePlus2 />
              從電腦上載
            </button>
          </>
        )}
      </div>
      {held && (
        <div className="row wrap">
          <span>等待配對 · {held.name}</span>
          <button
            disabled={busy}
            onClick={() => {
              hold(undefined);
              onHeld?.(false);
            }}
          >
            移除
          </button>
        </div>
      )}
      {err && <p className="error">{err}</p>}
    </>
  );
}
