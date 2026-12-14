const defaultSubjects = [
  "中國語文科",
  "英國語文科",
  "數學科",
  "人文科",
  "科學科",
  "常識科",
  "生活與社會科",
  "公民與社會發展科",
  "資訊科技科",
  "音樂科",
  "體育科",
  "視覺藝術科",
];
const storageKey = "CurriculumTeacherGemini.preferences";
export type Preferences = { author: string; subjects: string[] };
export function validatePreferences(value: Preferences): Preferences {
  const clean = (s: string) => {
    if (typeof s !== "string" || /[\u0000-\u001f\ufffe\uffff]/u.test(s))
      throw Error("名稱含有無效字元，請重新輸入。");
    return s.trim();
  };
  const author = clean(value.author);
  if (!author) throw Error("請填寫附註者名稱。");
  if (!Array.isArray(value.subjects)) throw Error("科目清單格式不正確。");
  const subjects = value.subjects.map(clean);
  const seen = new Set<string>();
  for (const name of subjects) {
    if (!name) throw Error("請填寫科目名稱或移除空白欄位。");
    const key = name.normalize("NFKC").toLowerCase();
    if (seen.has(key)) throw Error("科目重複，請核對「" + name + "」。");
    seen.add(key);
  }
  return { author, subjects };
}
export function preferences(): Preferences {
  const raw = localStorage.getItem(storageKey);
  if (raw) return validatePreferences(JSON.parse(raw));
  return { author: "教師自檢", subjects: [...defaultSubjects] };
}
export function savePreferences(value: Preferences) {
  const clean = validatePreferences(value);
  localStorage.setItem(storageKey, JSON.stringify(clean));
  return clean;
}
export function clearPreferences() {
  localStorage.removeItem(storageKey);
}
