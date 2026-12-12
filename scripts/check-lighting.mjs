import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");
const [category] = JSON.parse(await read("data/categories/workplace.json"));
const index = category.indicators.findIndex(item => item.name.includes("освещённости"));
const lighting = category.indicators[index];
const noise = category.indicators.find(item => item.name.includes("шума"));
const source = await read("src/application.js");
const { applicationRows, applicationSamples } = runInNewContext(
  source + "\n({ applicationRows, applicationSamples })",
  { document: { querySelector: () => null } }
);
const sample = {
  category, name: "Измерения", indicators: [lighting],
  measurementQuantities: { [index]: "2 помещения" }
};
applicationSamples.push(sample);

// Older drafts and unselected units must never silently select the point rate.
for (const amount of ["2 помещения", "2"]) {
  sample.measurementQuantities[index] = amount;
  const [row] = applicationRows();
  assert.equal(row.name, "Измерения");
  assert.ok(row.uncertainties.length);
}

sample.measurementFrequencies = { [index]: "2 раза в год" };
for (const unit of ["point", "source", "room", "workplace"]) {
  sample.measurementUnits = { [index]: unit };
  for (const [amount, expected] of [
    [1, "18.2"], [2, "18.2"], [10, "18.2"], [11, "18.2.1"],
    [20, "18.2.1"], [21, "18.2.2"], [50, "18.2.2"], [51, "18.2.3"]
  ]) {
    sample.measurementQuantities[index] = String(amount);
    const [row] = applicationRows();
    assert.equal(row.name, "Измерения (р. XI, п. " + (unit === "point" ? "18.1" : expected) + ")");
    assert.equal(row.uncertainties.length, 0);
    assert.ok(row.quantity.endsWith(": " + amount + ", 2 раза в год"));
  }
}

sample.measurementUnits[index] = "room";
for (const invalid of ["0", "-2", "1.5", "2 помещения"]) {
  sample.measurementQuantities[index] = invalid;
  assert.ok(applicationRows()[0].uncertainties.length);
}
sample.indicators = [noise, lighting];
sample.measurementQuantities = { [category.indicators.indexOf(noise)]: "1 помещение", [index]: "2" };
applicationSamples.push({ name: "Проба", quantity: "1 образец", indicators: [] });
const [mixed, food] = applicationRows();
assert.equal(mixed.name, "Измерения (р. XI, п. 12.2, 18.2)");
assert.ok(mixed.quantity.includes("(Помещение): 2, 2 раза в год"));
assert.equal(food.quantity, "1 образец");
console.log("Освещённость: единицы, границы объёма, черновики и смешанный перечень проверены.");
