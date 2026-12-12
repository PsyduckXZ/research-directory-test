import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const output = new URL("../dist/", import.meta.url);
const filename = "research-directory-sampling-trial.html";

async function report(file) {
  const html = await readFile(file, "utf8");
  const scripts = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), match => match[1]);
  const data = scripts.find(script => script.startsWith("window.RESEARCH_CATEGORIES = "));
  const app = scripts.find(script => script.includes("function applicationTariffs("));
  assert.ok(data && app, "Нужна стандартная HTML-сборка справочника");
  const cards = JSON.parse(data.slice(data.indexOf("=") + 1).trim().replace(/;$/, ""));
  const end = app.indexOf("const applicationSamples");
  assert.ok(end > 0, "В сборке изменился блок расчёта тарифов");
  const calculate = runInNewContext(app.slice(0, end) + "\napplicationTariffs");
  const rows = [];
  let total = 0;
  let affected = 0;
  for (const card of cards) {
    const before = rows.length;
    for (const [index, indicator] of card.indicators.entries()) {
      total++;
      const {price, name, type, basis, limit} = indicator;
      const {uncertainties} = calculate([indicator]);
      if (!uncertainties.length) continue;
      let reason = "Проверить формат или пробоподготовку";
      if (!price) reason = "Нет цены";
      else if (price.notApplicableReason?.trim() && price.source?.trim()) reason = "Неприменимо по источнику";
      else if (price.code === "Уточнить") reason = "Уточнить";
      else if (price.billingUnits) reason = "Выбор единицы измерения";
      else if (price.code.includes(" или ")) reason = "Выбор пункта";
      rows.push({
        section: card.code?.split(".")[0] ?? card.catalogSubgroup ?? "water",
        type, name, reason, code: card.code, title: card.title, row: index + 1,
        basis, limit, source: price?.source, justification: price?.notApplicableReason, detail: uncertainties.join("; ")
      });
    }
    if (rows.length > before) affected++;
  }
  return {total, cards: cards.length, affected, rows};
}

// Сравниваем с учётом повторяющихся строк. Перестановка строк не создаёт пробел.
function addedRows(current, previous) {
  const key = row => JSON.stringify([row.code, row.title, row.type, row.name, row.basis, row.limit, row.reason, row.detail, row.justification]);
  const counts = new Map();
  for (const row of previous) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);
  return current.filter(row => {
    const id = key(row);
    if (!counts.get(id)) return true;
    counts.set(id, counts.get(id) - 1);
    return false;
  });
}

const current = await report(new URL(filename, output));
const baseline = process.argv[2] ? await report(process.argv[2]) : null;
const added = baseline ? addedRows(current.rows, baseline.rows) : [];
const groups = new Map();
for (const row of current.rows) {
  const {section, type, name, reason} = row;
  const key = JSON.stringify([section, type, name, reason]);
  if (!groups.has(key)) groups.set(key, {section, type, name, reason, count: 0, examples: []});
  const group = groups.get(key);
  group.count++;
  const example = row.code ?? row.title;
  if (group.examples.length < 3 && !group.examples.includes(example)) group.examples.push(example);
}
const summary = [...groups.values()].sort((a, b) => b.count - a.count);
const reasons = Object.entries(Object.groupBy(current.rows, row => row.reason));
const lines = [
  "## Уточнения по прейскуранту",
  "Строк с уточнениями: " + current.rows.length + " из " + current.total +
    ". Карточек: " + current.affected + " из " + current.cards + ".",
  ...reasons.map(([reason, rows]) => "- " + reason + ": " + rows.length)
];
if (baseline) {
  lines.push("", "В базе: " + baseline.rows.length + ". Новых или изменённых уточнений: " + added.length + ".");
  for (const row of added.slice(0, 15)) lines.push("- " + [row.code ?? row.title, row.name, row.reason].join(" · "));
}
const markdown = lines.join("\n") + "\n";
console.log(markdown);
if (process.env.GITHUB_STEP_SUMMARY) await writeFile(process.env.GITHUB_STEP_SUMMARY, markdown, {flag: "a"});
await writeFile(new URL("tariff-report.json", output), JSON.stringify({
  ...current, summary, comparison: baseline ? {previous: baseline.rows.length, added} : null
}, null, 2) + "\n");
