import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const file = new URL("../dist/research-directory-sampling-trial.html", import.meta.url);
const html = await readFile(file, "utf8");
const scripts = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), match => match[1]);
const data = scripts.find(script => script.startsWith("window.RESEARCH_CATEGORIES = "));
const app = scripts.find(script => script.includes("function findCategories("));
assert.ok(data && app, "В сборке отсутствуют данные или код поиска");

// Исполняем поиск из готового файла до начала функций отображения карточек.
const start = app.indexOf("function normalize(");
const end = app.indexOf("function cloneTemplate(", start);
assert.ok(start >= 0 && end > start, "Изменились границы блока поиска в HTML");
const categories = JSON.parse(data.slice(data.indexOf("=") + 1).trim().replace(/;$/, ""));
const find = runInNewContext(app.slice(start, end) + "\nfindCategories", { categories });
for (const [query, expected] of [
  ["9.16.1.1", "9.16.1.1"],
  ["9.16.1.2.1", "9.16.1.2.1"],
  ["2.2.3", "2.2.3"],
  ["9-16-1-1", "9.16.1.1"],
]) {
  const codes = Array.from(find(query), match => match.category.code);
  assert.equal(codes[0], expected, query + " — ожидался первым " + expected + ", получено " + JSON.stringify(codes));
  console.log(query, "→", codes[0]);
}

const vinaigrette = Array.from(find("ВИНЕГРЕТ"), match => match.category.code).sort();
assert.deepEqual(vinaigrette, ["9.16.4.1", "9.16.4.2.1", "9.16.4.2.2"], "ВИНЕГРЕТ");
console.log("ВИНЕГРЕТ →", vinaigrette);
