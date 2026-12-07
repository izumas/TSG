// 文字の見やすさ（120章）のテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const css = readFileSync("src/app/globals.css", "utf8");

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx|ts)$/.test(name) ? [path] : [];
  });
}

test("ダークモードでも文字の基本色を明るい灰色にしない（白いカードの文字が読めなくなるため）", () => {
  assert.match(css, /color-scheme:\s*light/);
  assert.doesNotMatch(css, /@media\s*\(prefers-color-scheme:\s*dark\)/);
});

test("白背景で薄すぎる文字色（コントラスト比4.5未満）を使わない", () => {
  // 画面に直接書いたCSS（例：推移グラフの「color: #777;」）も対象
  const tooLight = /text-gray-(300|400)|color: ?"?#(999|aaa|bbb|ccc|888|777)\b|: "#999"/;
  const offenders = sourceFiles("src").filter((file) =>
    tooLight.test(readFileSync(file, "utf8"))
  );
  assert.deepEqual(offenders, []);
});

test("推移グラフ：吹き出しの日付・数値と目盛りに濃い文字色を直接指定（121章）", () => {
  const source = readFileSync("src/app/members/[id]/measurements/trends/MeasurementTrends.tsx", "utf8");
  assert.match(source, /labelStyle=\{TOOLTIP_LABEL_STYLE\}/);
  assert.match(source, /itemStyle=\{TOOLTIP_ITEM_STYLE\}/);
  assert.match(source, /TOOLTIP_LABEL_STYLE = \{ color: "#111827"/);
  assert.equal((source.match(/tick=\{AXIS_TICK\}/g) ?? []).length, 2);
  const page = readFileSync("src/app/members/[id]/measurements/trends/page.tsx", "utf8");
  assert.match(page, /\.trends-item-title \{[^}]*color: #111827/);
});
