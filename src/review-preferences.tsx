import { useEffect, useState } from "react";
import { Plus, Save, Trash2, UserRoundPen, LibraryBig } from "lucide-react";
import { type Preferences, savePreferences } from "./preferences";

export function ReviewPreferences({
  config,
  refresh,
  busy,
}: {
  config: Preferences;
  refresh: () => Promise<void>;
  busy: boolean;
}) {
  const [author, setAuthor] = useState(config.author);
  const [subjects, setSubjects] = useState(config.subjects);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  // A restore or workspace reset may replace the settings on this same page.
  const snapshot = JSON.stringify(config);
  useEffect(() => {
    setAuthor(config.author);
    setSubjects(config.subjects);
    setError("");
  }, [snapshot]);

  const dirty = JSON.stringify({ author, subjects }) !== snapshot;
  function changed() {
    setMessage("");
    setError("");
  }
  async function save() {
    changed();
    try {
      const saved = savePreferences({ author, subjects });
      setAuthor(saved.author);
      setSubjects(saved.subjects);
      await refresh();
      setMessage("設定已儲存。");
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <div className="panel settings reviewPrefs">
      <h2>
        <UserRoundPen size={21} />
        <label htmlFor="authorName">附註者名稱</label>
      </h2>
      <p>
        新定稿的 Word 批註及 PDF
        註解會使用此名稱。原有附註及過往版本保留原署名。
      </p>
      <input
        id="authorName"
        value={author}
        disabled={busy}
        placeholder="例如　課程組主席"
        onChange={(e) => {
          changed();
          setAuthor(e.target.value);
        }}
      />
      <h2>
        <LibraryBig size={21} />
        科目清單<small>{subjects.length} 個科目</small>
      </h2>
      <p>
        可直接修改名稱。新增審核及參考文件時會使用這份清單，既有記錄的科目維持不變。
      </p>
      <div className="subjectInputs">
        {subjects.map((subject, i) => (
          <div className="row" key={i}>
            <input
              value={subject}
              aria-label={"科目 " + (i + 1)}
              disabled={busy}
              placeholder="輸入新科目名稱"
              onChange={(e) => {
                changed();
                setSubjects(
                  subjects.map((s, j) => (i === j ? e.target.value : s)),
                );
              }}
            />
            <button
              className="icon"
              aria-label={"移除科目 " + (subject || i + 1)}
              title="移除科目"
              disabled={busy}
              onClick={() => {
                changed();
                setSubjects(subjects.filter((_, j) => i !== j));
              }}
            >
              <Trash2 />
            </button>
          </div>
        ))}
      </div>
      <div className="between flex prefActions">
        <button
          className="accent"
          disabled={busy}
          onClick={(e) => {
            changed();
            const panel = e.currentTarget.closest(".reviewPrefs");
            setSubjects([...subjects, ""]);
            requestAnimationFrame(() =>
              panel.querySelectorAll("input")[subjects.length + 1]?.focus(),
            );
          }}
        >
          <Plus />
          新增科目
        </button>
        <div className="row flex">
          {error ? (
            <span role="alert" className="error">
              {error}
            </span>
          ) : (
            <small role="status">{dirty ? "尚未儲存" : message}</small>
          )}
          <button className="primary" disabled={busy || !dirty} onClick={save}>
            <Save />
            儲存設定
          </button>
        </div>
      </div>
    </div>
  );
}
