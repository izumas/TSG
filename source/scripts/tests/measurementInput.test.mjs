// 身体測定の入力欄の自動移動と、DF870のQRコードの内容の読み取りのテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  appendDecimalPoint,
  createDelayedFocus,
  LONG_FIELD_DELAY_MS,
  NEXT_FIELD_DELAY_MS as DELAY,
  normalizeDecimalInput,
  SHORT_FIELD_DELAY_MS,
} from "../../src/lib/delayedFocus.ts";
import { parseDF870QrText } from "../../src/lib/parseDF870Qr.ts";

function setup({ next = "" } = {}) {
  const input = { name: "身長" };
  const target = { value: next, focused: 0, focus() { this.focused += 1; } };
  const state = { active: input };
  const auto = createDelayedFocus({ getActiveElement: () => state.active });
  return { input, target, state, auto };
}

test("待ち時間は短め1.5秒・長め2秒（111〜113章）", () => {
  assert.equal(SHORT_FIELD_DELAY_MS, 1500);
  assert.equal(LONG_FIELD_DELAY_MS, 2000);
  assert.equal(DELAY, 1500);
});

test("小数点ボタン：末尾に「.」を付ける。二重には付けない", () => {
  assert.equal(appendDecimalPoint("48"), "48.");
  assert.equal(appendDecimalPoint(""), ".");
  assert.equal(appendDecimalPoint("48."), "48.");
  assert.equal(appendDecimalPoint("48.5"), "48.5");
});

test("小数点ボタンを押したら数え直し、「.」の直後は移らない。数字を足すと2秒で移る", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { input, target, auto } = setup();
  auto.schedule(input, "48", () => target, LONG_FIELD_DELAY_MS);
  t.mock.timers.tick(1500);
  auto.schedule(input, appendDecimalPoint("48"), () => target, LONG_FIELD_DELAY_MS);
  t.mock.timers.tick(10000);
  assert.equal(target.focused, 0);
  auto.schedule(input, ".", () => target, LONG_FIELD_DELAY_MS);
  t.mock.timers.tick(10000);
  assert.equal(target.focused, 0, "小数点だけでも移らない");
  auto.schedule(input, "48.5", () => target, LONG_FIELD_DELAY_MS);
  t.mock.timers.tick(LONG_FIELD_DELAY_MS - 1);
  assert.equal(target.focused, 0);
  t.mock.timers.tick(1);
  assert.equal(target.focused, 1);
});

test("小数点ボタン：体重・体脂肪率・骨格筋量だけに出す。type=button で保存しない", () => {
  for (const file of [
    "src/app/members/[id]/measurements/NewMeasurementForm.tsx",
    "src/app/members/[id]/measurements/[recordId]/edit/EditMeasurementForm.tsx",
  ]) {
    const source = fs.readFileSync(file, "utf8");
    const withButton = [...source.matchAll(/label: "([^"]+)"[^}]*showDecimalButton: true/g)].map((m) => m[1]);
    assert.deepEqual(withButton, ["体重（kg）", "体脂肪率（%）", "骨格筋量（kg）"], file);
  }
  const fields = fs.readFileSync("src/app/members/[id]/measurements/MeasurementFormFields.tsx", "utf8");
  assert.match(fields, /field\.showDecimalButton && \(\s*<button\s+type="button"/);
});

test("欄ごとの待ち時間：2秒の欄は2秒たつまで移らない。入力のたびに数え直す", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { input, target, auto } = setup();
  auto.schedule(input, "48", () => target, LONG_FIELD_DELAY_MS);
  t.mock.timers.tick(1900);
  auto.schedule(input, "48.", () => target, LONG_FIELD_DELAY_MS);
  t.mock.timers.tick(5000);
  assert.equal(target.focused, 0, "小数点の直後は移らない");
  auto.schedule(input, "48.5", () => target, LONG_FIELD_DELAY_MS);
  t.mock.timers.tick(LONG_FIELD_DELAY_MS - 1);
  assert.equal(target.focused, 0);
  t.mock.timers.tick(1);
  assert.equal(target.focused, 1);
});

test("数値欄の文字：全角・句点は半角の数字と小数点に、それ以外は取り除く", () => {
  assert.equal(normalizeDecimalInput("１７０．５"), "170.5");
  assert.equal(normalizeDecimalInput("48。5"), "48.5");
  assert.equal(normalizeDecimalInput("12a3 kg"), "123");
  assert.equal(normalizeDecimalInput("50."), "50.");
});

test("身体測定の各欄の待ち時間：身長・腹囲・基礎代謝量・内臓脂肪指数は1.5秒、体重・体脂肪率・骨格筋量は3秒", () => {
  const expected = {
    "身長（cm）": "SHORT",
    "腹囲（cm）": "SHORT",
    "体重（kg）": "LONG",
    "体脂肪率（%）": "LONG",
    "骨格筋量（kg）": "LONG",
    "基礎代謝量（kcal）": "SHORT",
    "内臓脂肪指数": "SHORT",
  };
  for (const file of [
    "src/app/members/[id]/measurements/NewMeasurementForm.tsx",
    "src/app/members/[id]/measurements/[recordId]/edit/EditMeasurementForm.tsx",
  ]) {
    const source = fs.readFileSync(file, "utf8");
    for (const [label, kind] of Object.entries(expected)) {
      const pattern = new RegExp(
        `label: "${label.replace(/[()（）%]/g, "\\$&")}"[^}]*autoAdvanceDelayMs: ${kind}_FIELD_DELAY_MS`
      );
      assert.match(source, pattern, `${file} ${label}`);
    }
  }
});

test("身体測定の数値欄は inputMode=decimal の文字欄", () => {
  const source = fs.readFileSync("src/app/members/[id]/measurements/MeasurementFormFields.tsx", "utf8");
  assert.match(source, /type="text"\s+inputMode="decimal"/);
  assert.equal(source.includes('type="number"'), false);
});

test("止まったら次の欄へ移る（初期値1.5秒）。値は変えない", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { input, target, auto } = setup();
  auto.schedule(input, "170", () => target);
  t.mock.timers.tick(DELAY - 1);
  assert.equal(target.focused, 0);
  t.mock.timers.tick(1);
  assert.equal(target.focused, 1);
  assert.equal(target.value, "");
});

test("小数点・複数桁の入力の途中では移らない", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { input, target, auto } = setup();
  for (const value of ["1", "17", "170", "170.", "170.5"]) {
    auto.schedule(input, value, () => target);
    t.mock.timers.tick(DELAY - 100);
    assert.equal(target.focused, 0, value);
  }
  t.mock.timers.tick(100);
  assert.equal(target.focused, 1);
});

test("空欄・小数点で終わる入力では移らない", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const value of ["", " ", "170."]) {
    const { input, target, auto } = setup();
    auto.schedule(input, value, () => target);
    t.mock.timers.tick(DELAY * 2);
    assert.equal(target.focused, 0, JSON.stringify(value));
  }
});

test("別の欄へ移っていたら動かない。取り消しでも動かない", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const moved = setup();
  moved.auto.schedule(moved.input, "170", () => moved.target);
  moved.state.active = { name: "ほかの欄" };
  t.mock.timers.tick(DELAY);
  assert.equal(moved.target.focused, 0);

  const cancelled = setup();
  cancelled.auto.schedule(cancelled.input, "170", () => cancelled.target);
  cancelled.auto.cancel();
  t.mock.timers.tick(DELAY);
  assert.equal(cancelled.target.focused, 0);
});

test("次の欄に入力済みなら移らない（戻って修正できる）", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { input, target, auto } = setup({ next: "75" });
  auto.schedule(input, "170", () => target);
  t.mock.timers.tick(DELAY);
  assert.equal(target.focused, 0);
  assert.equal(target.value, "75");
});

test("次の欄が無い（最後の欄）ときは何もしない", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { input, auto } = setup();
  auto.schedule(input, "170", () => null);
  t.mock.timers.tick(DELAY);
});

test("保存の入口：測定フォームに送信ボタンを置かない（Enterで勝手に保存されないように）", () => {
  for (const file of [
    "src/app/members/[id]/measurements/NewMeasurementForm.tsx",
    "src/app/members/[id]/measurements/[recordId]/edit/EditMeasurementForm.tsx",
  ]) {
    const source = fs.readFileSync(file, "utf8");
    assert.equal(source.includes('type="submit"'), false, file);
    assert.equal(source.includes("requestSubmit"), false, file);
    assert.match(source, /onSubmit=\{\(e: FormEvent<HTMLFormElement>\) => e\.preventDefault\(\)\}/, file);
    assert.match(source, /type="button"\s+onClick=\{handleSave\}/, file);
  }
});

test("DF870の形式：各項目を読み取る", () => {
  const parsed = parseDF870QrText(
    "DF870&SY=2026&SM=10&SD=15&HI=158.0&WA=70.5&WT=48.50&BP=27.30&FB=13.25&BV=1.90&WX=14.45&SS=13.75&BL=1100&VF=3"
  );
  assert.equal(parsed.measurementDate, "2026-10-15");
  assert.equal(parsed.height, 158);
  assert.equal(parsed.waistCircumference, 70.5);
  assert.equal(parsed.weight, 48.5);
  assert.equal(parsed.bodyFatPercentage, 27.3);
  assert.equal(parsed.muscleMass, 14.45);
  assert.equal(parsed.basalMetabolicRate, 1100);
  assert.equal(parsed.visceralFatIndex, 3);
  assert.equal(parsed.leanBodyMass, 33.35);
});

test("DF870の形式：別のQRコードは読み取らない", () => {
  assert.equal(parseDF870QrText("https://example.com/"), null);
  assert.equal(parseDF870QrText(""), null);
});
