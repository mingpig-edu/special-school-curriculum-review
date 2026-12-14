// Standalone as well as extension use. Never infer checked pages or missing notes.
const fields = [
  "target",
  "quote",
  "category",
  "severity",
  "text",
  "source",
  "evidence",
];
const retry = "請複製整段回覆，或改用「逐行修正指令」。";
function fail(message: string): never {
  throw new Error(message);
}

export function linePrompt(job?: string, batch?: string, pages?: string[]) {
  const scope =
    job && batch && pages
      ? "工作 " +
        job +
        "，批次 " +
        batch +
        "，受審頁 " +
        pages.join("、") +
        "。請核對有否遺漏。"
      : "沿用原本的工作代號、批次、受審頁和實際檢查結果。";
  return [
    "請將上一份教材審核結果完整轉成下列逐行純文字，保留全部建議、原句與引文。不要 JSON。只輸出一個純文字程式碼區塊，無前言、列表、表格或其他解釋。",
    scope +
      "工作代號、批次和頁行代號保留前導零。只列真正檢查過的頁面。缺頁列在未查，不可假稱已檢查。",
    "以下為格式，請替換欄位說明。用半形 | 分隔。每則建議一行，欄內不得換行。沒有內容填 - 。如原文有 | 改為全形 ｜。嚴重程度只填 必須修訂、建議改善 或 待核實。沒有建議時省略建議行，末行填 結束|0。末行數目必須等於建議行數。",
    "特校課審通|" + (job || "工作代號") + "|" + (batch || "批次"),
    "已查|已檢查頁代號，以逗號分隔",
    "未查|未檢查頁代號，以逗號分隔",
    "版面|已檢查或未檢查（無圖片填未檢查）",
    "建議|受審行代號|逐字原句|範疇|嚴重程度|問題及改寫|指引行代號|逐字引文",
    "結束|建議總數",
  ].join("\n");
}

function readLines(input: string) {
  const rows = input
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  function row(i: number, name: string, length = 2) {
    const parts = rows[i]?.split("|").map((s) => s.trim());
    if (!parts || parts[0] !== name || parts.length !== length)
      fail(
        "逐行回覆第 " +
          (i + 1) +
          " 行應為「" +
          name +
          "」，共 " +
          length +
          " 欄。請複製完整程式碼區塊。",
      );
    return parts.slice(1);
  }
  function pages(value: string) {
    if (value === "-" || value === "無") return [];
    return value.split(/[,，、\s]+/);
  }
  const [job, batch] = row(0, "課審通", 3);
  const checked = pages(row(1, "已查")[0]);
  const missing = pages(row(2, "未查")[0]);
  const layout = row(3, "版面")[0];
  if (!["已檢查", "未檢查"].includes(layout))
    fail("版面欄須填「已檢查」或「未檢查」。");
  if (rows.length < 5 || !rows.at(-1).startsWith("結束|"))
    fail("缺少「結束」行，請等回覆完成後複製整段。");
  const count = row(rows.length - 1, "結束")[0];
  if (!/^\d+$/.test(count) || Number(count) !== rows.length - 5)
    fail(
      "收到 " +
        (rows.length - 5) +
        " 行建議，與結束行的數目不符。請核對是否缺行或多了換行。",
    );
  const notes = rows.slice(4, -1).map((_, i) => {
    const values = row(i + 4, "建議", 8);
    return Object.fromEntries(
      fields.map((k, j) => [k, values[j] === "-" ? "" : values[j]]),
    );
  });
  return { job, batch, checked, missing, layout, notes };
}

// Accept presentation differences only. Require explicit closing delimiters,
// separate elements, unique keys and a single top-level object.
function readObject(input: string) {
  const marks = {
    "｛": "{",
    "｝": "}",
    "［": "[",
    "］": "]",
    "，": ",",
    "：": ":",
  };
  const pairs = { '"': '"', "'": "'", "“": "”", "‘": "’", "＂": "＂" };
  let i = 0;
  const repairs = new Set<string>();
  function problem(reason: string): never {
    const lines = input.slice(0, i).split("\n");
    fail(
      "回覆第 " +
        lines.length +
        " 行第 " +
        (lines.at(-1).length + 1) +
        " 字附近" +
        reason +
        "。" +
        retry,
    );
  }
  function peek(): string {
    while (i < input.length && /[\s\u200b\u200e\u200f\u2060]/u.test(input[i]))
      i++;
    if (marks[input[i]]) repairs.add("全形標點");
    return marks[input[i]] || input[i] || "";
  }
  function quoted(key: boolean, field: string): string {
    const open = input[i++],
      close = pairs[open];
    const content = ["text", "quote", "evidence", "category"].includes(field);
    if (open !== '"') repairs.add("引號");
    let raw = '"';
    while (i < input.length) {
      const ch = input[i++];
      if (ch === "\\") {
        if (input[i] === "'" && open === "'") {
          raw += "'";
          i++;
          continue;
        }
        if (!/^(?:["\\\/bfnrt]|u[\da-fA-F]{4})/.test(input.slice(i, i + 5))) {
          raw += "\\\\";
          repairs.add("反斜線");
        } else raw += ch + input[i++];
        continue;
      }
      if (ch === close) {
        const pos = i,
          next = peek();
        const comma =
          next === "," &&
          (input[i] === "," ||
            /^[，,]\s*["'“‘＂}｝]/u.test(input.slice(i, i + 96)));
        if (!content || key || !next || next === "}" || comma || next === "]") {
          try {
            return JSON.parse(raw + '"');
          } catch {
            problem("的引號或斜線有誤");
          }
        }
        // A quote inside prose is only recoverable inside the same field.
        if (
          next === ":" ||
          next === "{" ||
          /^["“＂](?:source|text|category|severity|evidence|quote|target)["”＂]\s*[:：]/.test(
            input.slice(i, i + 80),
          )
        )
          problem("缺少分隔符號");
        repairs.add("內文引號");
        i = pos;
      }
      if (ch.charCodeAt(0) < 32) {
        repairs.add("換行或控制字元");
        raw += JSON.stringify(ch).slice(1, -1);
      } else raw += ch === '"' ? '\\"' : ch;
    }
    problem("的文字未結束");
  }
  function value(depth: number, field = ""): any {
    if (depth > 6) problem("層次過多");
    const ch = peek();
    if (pairs[ch]) return quoted(false, field);
    if (ch !== "{" && ch !== "[") {
      if (["job", "batch"].includes(field)) {
        const id = input.slice(i, i + 32).match(/^[a-zA-Z0-9_-]+/);
        if (id) {
          repairs.add("代號引號");
          i += id[0].length;
          return id[0];
        }
      }
      const literal =
        /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(
          input.slice(i, i + 64),
        );
      if (literal) {
        i += literal[0].length;
        if (literal[0] === "null" && ["source", "evidence"].includes(field)) {
          repairs.add("空白引文欄");
          return "";
        }
        return JSON.parse(literal[0]);
      }
      problem("應有引號或括號");
    }
    const array = ch === "[",
      end = array ? "]" : "}";
    const out = array ? [] : Object.create(null);
    i++;
    if (peek() === end) {
      i++;
      return out;
    }
    while (i < input.length) {
      if (array) out.push(value(depth + 1, field));
      else {
        let name: string;
        if (pairs[peek()]) name = quoted(true, "");
        else {
          const key = /^[a-zA-Z_][a-zA-Z_0-9]*/.exec(input.slice(i, i + 64));
          if (!key) problem("缺少欄位名稱");
          name = key[0];
          i += name.length;
          repairs.add("欄位引號");
        }
        if (Object.hasOwn(out, name)) problem("有重複欄位");
        if (peek() !== ":") problem("缺少冒號");
        i++;
        out[name] = value(depth + 1, name);
      }
      const sep = peek();
      if (sep === end) {
        i++;
        return out;
      }
      if (!sep) break;
      if (sep !== ",") problem("缺少逗號或括號不配對");
      i++;
      if (peek() === end) {
        repairs.add("末尾逗號");
        i++;
        return out;
      }
    }
    problem("未見結尾，可能只複製了部分回覆");
  }
  const obj = value(0);
  if (peek()) problem("有多份結果或多餘括號，請只保留一份完整回覆");
  return { obj, repairs: [...repairs] };
}

export function parseReply(raw: string) {
  if (!raw.trim() || raw.length > 1e6) fail("回覆空白或過長，請重新選取。");
  let input = raw.trim();
  if (/^"\s*\{/.test(input)) {
    try {
      const decoded = JSON.parse(input);
      if (typeof decoded === "string") input = decoded.trim();
    } catch {}
  }
  const fence = /^(\x60{3}|~{3})(?:json|text|plaintext)?/i.exec(input);
  if (fence && input.endsWith(fence[1]))
    input = input.slice(fence[0].length, -3).trim();
  input = input.replace(
    /^(?:text|plaintext|純文字)\s*\r?\n(?=(?:特校)?課審通\s*\|)/i,
    "",
  );
  let parsed: { obj: any; repairs: string[] };
  if (/^(?:特校)?課審通\s*\|/.test(input)) {
    input = input.replace(/^特校課審通(?=\s*\|)/, "課審通");
    parsed = { obj: readLines(input), repairs: ["逐行格式轉換"] };
  } else {
    const first = input.search(/[｛{]/);
    const last = Math.max(input.lastIndexOf("}"), input.lastIndexOf("｝"));
    if (first < 0) fail("找不到工作資料的開頭。" + retry);
    if (last < first) fail("找不到回覆結尾。" + retry);
    if (
      /[\[\]［］}｝]/.test(input.slice(0, first)) ||
      /[\[\]［］{｛]/.test(input.slice(last + 1))
    )
      fail("回覆外有其他括號，請只複製一份完整回覆。");
    parsed = readObject(input.slice(first, last + 1));
    if (first || last !== input.length - 1) parsed.repairs.push("前後說明");
  }
  const { obj } = parsed;
  if (
    typeof obj?.job !== "string" ||
    !obj.job ||
    typeof obj.batch !== "string" ||
    !obj.batch
  )
    fail("未找到工作代號或批次。請由回覆開頭複製，包含 job 和 batch。");
  if (
    !["checked", "missing", "notes"].every((k) => Array.isArray(obj[k])) ||
    ![...obj.checked, ...obj.missing].every((id) => typeof id === "string") ||
    obj.notes.length > 500
  )
    fail("頁面清單或建議清單不完整，請用逐行修正指令重新取得整批。");
  for (const [i, n] of obj.notes.entries()) {
    if (
      !n ||
      !fields.every((k) => typeof n[k] === "string") ||
      !n.target.trim() ||
      !n.text.trim() ||
      !n.category.trim()
    )
      fail("第 " + (i + 1) + " 則建議缺少欄位，請用逐行修正指令重新取得整批。");
  }
  return parsed;
}
