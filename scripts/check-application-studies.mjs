import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const html = await readFile(new URL("../dist/research-directory-sampling-trial.html", import.meta.url), "utf8");
const scripts = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), match => match[1]);
const data = scripts.find(script => script.startsWith("window.RESEARCH_CATEGORIES = "));
const app = scripts.find(script => script.includes("function applicationStudyNotes("));
assert.ok(data && app, "В сборке отсутствуют данные или редактор заявления");
const categories = JSON.parse(data.slice(data.indexOf("=") + 1).trim().replace(/;$/, ""));
const start = app.indexOf("function applicationStudyNotes(");
const end = app.indexOf("function openApplicationSample(", start);
assert.ok(end > start);
const studyNotes = runInNewContext(app.slice(start, end) + "\napplicationStudyNotes");

let cards = 0;
let groups = 0;
for (const category of categories) {
  const indicators = category.indicators ?? [];
  const notes = studyNotes(indicators);
  assert.equal(notes.length, indicators.length);
  const variants = new Map();
  for (const [index, indicator] of indicators.entries()) {
    const key = [indicator.type, indicator.name, indicator.price?.note].join("\t");
    if (!variants.has(key)) variants.set(key, []);
    variants.get(key).push(index);
  }
  let hasVariants = false;
  for (const indices of variants.values()) {
    if (indices.length === 1) {
      const [index] = indices;
      assert.equal(notes[index], indicators[index].price?.note, category.code);
      continue;
    }
    hasVariants = true;
    groups++;
    assert.equal(new Set(indices.map(index => notes[index])).size, indices.length, category.code);
    for (const index of indices) {
      const { limit, basis, price } = indicators[index];
      for (const part of [limit, basis, price?.note].filter(Boolean)) {
        assert.ok(notes[index].includes(part), category.code + " — " + part);
      }
    }
  }
  if (hasVariants) cards++;
}

const meat = categories.find(category => category.code === "1.1.1.1");
const cesium = meat.indicators.filter(item => item.name.startsWith("Цезий-137"));
const notes = studyNotes(cesium);
assert.equal(notes.length, 2);
assert.match(notes[0], /200 Бк\/кг.*позиция 1/u);
assert.match(notes[1], /300 Бк\/кг.*оленины.*позиция 2/u);
console.log("Карточек с совпадениями:", cards, "групп:", groups);
