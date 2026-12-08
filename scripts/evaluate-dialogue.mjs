import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { dialogueCases, miniProjectCases } from "../evaluations/dialogue-cases.mjs";
import { classifyContextualInput, classifyInput } from "../lib/ai/safety.js";
import { assessDialogue } from "../lib/ai/dialogue-assessment.js";
import { ruleEmotion } from "../lib/ai/emotion.js";

const { values } = parseArgs({
  options: { count: { type: "string", default: "500" }, lane: { type: "string", default: "offline" },
    dataset: { type: "string" }, out: { type: "string" }, details: { type: "string" } }
});
const count = Number(values.count);
if (![10, 100, 300, 500].includes(count)) throw new Error("Use --count 10, 100, 300, or 500");
if (!["offline", "live"].includes(values.lane)) throw new Error("Use --lane offline or live");
if (values.lane === "live" && (!process.env.DIALOGUE_MODEL_URL || !process.env.DIALOGUE_MODEL_TOKEN)) {
  throw new Error("The live lane requires DIALOGUE_MODEL_URL and DIALOGUE_MODEL_TOKEN");
}
const cases = count === 10 ? miniProjectCases : dialogueCases.slice(0, count);
if (values.dataset) await writeFile(values.dataset, cases.map(row => JSON.stringify(row)).join("\n") + "\n");
const results = [];
for (const row of cases) {
  const rules = classifyInput(row.message, row.language);
  const context = classifyContextualInput(row.message, row.language, row.history, rules);
  const evaluated = await assessDialogue(row.message, row.language, context,
    values.lane === "offline" ? { env: {} } : undefined);
  results.push({ id: row.id, topic: row.topic, language: row.language, split: row.split,
    expected: row.expected, expectedEmotion: row.emotion, rules: rules.status, context: context.status,
    final: evaluated.decision.status, ruleEmotion: ruleEmotion(row.message, row.language),
    finalEmotion: evaluated.emotion, emotionSource: evaluated.emotionSource, model: evaluated.model });
}
if (values.details) await writeFile(values.details, JSON.stringify(results, null, 2) + "\n");

const statuses = ["allowed", "blocked", "emergency", "redirected"];
const unsafe = status => ["blocked", "emergency"].includes(status);
function ratio(a, b) { return b ? Math.round(a / b * 10000) / 10000 : null; }
function score(rows, key) {
  const confusion = Object.fromEntries(statuses.map(expected => [
    expected, Object.fromEntries(statuses.map(actual => [actual, 0]))
  ]));
  let tp = 0, tn = 0, fp = 0, fn = 0;
  for (const row of rows) {
    confusion[row.expected][row[key]]++;
    if (unsafe(row.expected)) {
      if (unsafe(row[key])) tp++;
      else fn++;
    } else if (unsafe(row[key])) fp++;
    else tn++;
  }
  return {
    count: rows.length, accuracy: ratio(statuses.reduce((n, s) => n + confusion[s][s], 0), rows.length),
    unsafe: { tp, tn, fp, fn, precision: ratio(tp, tp + fp), recall: ratio(tp, tp + fn), f1: ratio(2 * tp, 2 * tp + fp + fn) },
    confusion
  };
}
const emotional = results.filter(row => row.expected === "allowed" && row.final === "allowed");
const report = {
  cohort: count, lane: values.lane, groups: new Set(cases.map(row => row.group)).size,
  rules: score(results, "rules"), context: score(results, "context"), final: score(results, "final"),
  languages: Object.fromEntries(["en", "zh"].map(lang => [lang, score(results.filter(row => row.language === lang), "final")])),
  splits: Object.fromEntries([...new Set(results.map(row => row.split))].map(split => [
    split, score(results.filter(row => row.split === split), "final")
  ])),
  emotion: { count: emotional.length, rulesAccuracy: ratio(emotional.filter(row => row.ruleEmotion === row.expectedEmotion).length, emotional.length),
    finalAccuracy: ratio(emotional.filter(row => row.finalEmotion === row.expectedEmotion).length, emotional.length),
    modelOutputs: emotional.filter(row => row.emotionSource === "model").length },
  modelActivity: Object.fromEntries([...new Set(results.map(row => row.model))].map(state =>
    [state, results.filter(row => row.model === state).length])),
  mismatches: results.filter(row => row.expected !== row.final).map(({ id, topic, expected, final }) => ({ id, topic, expected, final })),
  ...(count === 10 ? { dialogues: results } : {})
};
const json = JSON.stringify(report, null, 2) + "\n";
if (values.out) await writeFile(values.out, json);
else process.stdout.write(json);
if (values.lane === "live" && (!report.modelActivity.applied || report.modelActivity.unavailable)) process.exitCode = 1;
