// node tests/paired.mjs  (Node 24)
import assert from "node:assert/strict";
import { alignWord } from "../src/word-layout.ts";
import { wordParaAllowed } from "../src/scope.ts";

const page = (...labels) => ({ lines: labels.map((t) => ({ t })) });
const first = page("活動一閱讀短文", "作答題目", "圈出正確答案", "重複文字");
const second = page("活動二配對練習", "作答題目", "把圖片與字詞連線");
const pages = [first, second];
const paras = [
  "活動一閱讀短文",
  "作答題目",
  "圈出正確答案",
  "重複文字",
  "活動二配對練習",
  "作答題目",
  "把圖片與字詞連線",
  "重複文字",
];
const layout = alignWord(pages, paras, [3, 6, 7], true);
assert.deepEqual(layout.missing, [3, 7]);
assert.equal(first.lines[1].para, undefined);
assert.equal(first.lines[1].suggested, 1);
assert.equal(second.lines[1].suggested, 5);
assert.equal(second.lines[2].para, 6);
const scope = new Set(["A-P01"]);
assert.equal(wordParaAllowed({ pages, paired: true }, 6, 0, scope, 0), false);
assert.equal(wordParaAllowed({ pages, paired: true }, 6, 1, scope, 0), false);
assert.equal(wordParaAllowed({ pages, paired: true }, 0, 0, scope, 0), true);
assert.throws(
  () => alignWord([page("新課文教材不同版本")], paras, [], true),
  /文字差異/,
);
const ocr = { ...page(...paras), ocr: true };
alignWord([ocr], paras, [], true);
assert.equal(ocr.lines[0].para, undefined);
console.log("Paired review checks passed");
