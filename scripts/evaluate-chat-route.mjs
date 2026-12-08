import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { dialogueCases } from "../evaluations/dialogue-cases.mjs";
import { CHINA_TOURISM_FAQS } from "../data/china-tourism-faq.js";

const { values } = parseArgs({
  options: { baseline: { type: "string" }, out: { type: "string" },
    reviewer: { type: "string" }, key: { type: "string" } }
});
if (!values.baseline) throw new Error("Pass a baseline checkout using --baseline");
if (Boolean(values.reviewer) !== Boolean(values.key)) throw new Error("Supply both --reviewer and --key");
const candidate = (await import("../app/api/chat/route.js")).POST;
const baseline = (await import(pathToFileURL(resolve(values.baseline, "app/api/chat/route.js")))).POST;

const CONVERSATION_ID = "9adafb6a-cd16-4593-9d25-d119459f3302";
const USER_ID = "047543c0-4514-4b66-9b38-411d7e9ec4ce";
const BASELINE_COMMIT = "9d1b52e5882e23e6e9987d53ea5af182e5fa6e5a";
const DATABASE_DELAY_MS = 8;
Object.assign(process.env, {
  NODE_ENV: "test", ALLOW_LOCAL_DEMO: "false", AI_MOCK_MODE: "true",
  FAQ_BANK_SOURCE: "local", SUPABASE_URL: "https://fixture-db.example.test",
  SUPABASE_PUBLISHABLE_KEY: "fixture-publishable-key", SUPABASE_SERVICE_ROLE_KEY: "fixture-service-key",
  DIALOGUE_MODEL_URL: "", TRAVEL_PREFERENCES_ENABLED: "false"
});

let history = [];
let databaseCalls = 0;
globalThis.fetch = async (url, options) => {
  const target = new URL(url);
  assert.equal(target.origin, process.env.SUPABASE_URL);
  databaseCalls++;
  await wait(DATABASE_DELAY_MS);
  if (target.pathname === "/auth/v1/user") return Response.json({ id: USER_ID });
  if (target.pathname === "/rest/v1/conversations") return Response.json([{ id: CONVERSATION_ID }]);
  if (target.pathname === "/rest/v1/messages" && options.method === "GET") return Response.json([...history].reverse());
  if (["/rest/v1/rpc/consume_chat_quota", "/rest/v1/rpc/store_persona_exchange"].includes(target.pathname)) return Response.json(true);
  return Response.json({ error: "Unexpected fixture request" }, { status: 500 });
};

async function turn(call, row, continued) {
  history = row.history;
  databaseCalls = 0;
  const start = performance.now();
  const response = await call(new Request("https://tourmate.example.test/api/chat", {
    method: "POST", headers: { Authorization: "Bearer fixture-session", "Content-Type": "application/json" },
    body: JSON.stringify({ language: row.language, message: row.message,
      ...(continued ? { conversationId: CONVERSATION_ID } : {}) })
  }));
  const data = await response.json();
  const duration = performance.now() - start;
  assert.equal(response.status, 200, JSON.stringify(data));
  assert.ok(data.reply);
  return { duration, databaseCalls, reply: data.reply, safety: data.safety.status, sources: data.sources };
}

const samplesByScenario = dialogueCases.filter(row => row.id.endsWith(row.group % 2 ? "-1" : "-6"));
const regular = samplesByScenario.filter(row => row.history.length === 0);
const reviewedQuestions = ["CN002", "CN005", "CN012", "CN013", "CN025", "CN032", "CN044", "CN052", "CN057", "CN071"];
const emotionBilingual = [
  { en: "I'm a little worried.", zh: "我有点担心。" },
  { en: "I'm frustrated.", zh: "我很烦躁。" },
  { en: "I'm disappointed.", zh: "我很失望。" }
];
const reviewTurns = [
  ...samplesByScenario.slice(0, 30),
  ...reviewedQuestions.flatMap((id, index) => {
    const faq = CHINA_TOURISM_FAQS.find(row => row.id === id);
    const cue = emotionBilingual[index % emotionBilingual.length];
    return ["en", "zh"].map(language => ({
      id: `E-${id}-${language}`, language, history: [],
      message: cue[language] + (language === "en" ? " " : "") + faq[`question_${language}`]
    }));
  })
];
const samples = { fresh: { baseline: [], candidate: [] }, continued: { baseline: [], candidate: [] } };
for (const route of [baseline, candidate]) await turn(route, regular[0], false);

for (const [scope, bucket] of Object.entries(samples)) {
  for (const [i, row] of regular.slice(0, 40).entries()) {
    const order = i % 2 ? [["baseline", baseline], ["candidate", candidate]] : [["candidate", candidate], ["baseline", baseline]];
    for (const [version, route] of order) bucket[version].push(await turn(route, row, scope === "continued"));
  }
}

function summarize(rows) {
  const sorted = rows.map(row => row.duration).sort((a, b) => a - b);
  const percentile = p => Number(sorted[Math.ceil(p * sorted.length) - 1].toFixed(2));
  const calls = [...new Set(rows.map(row => row.databaseCalls))].sort((a, b) => a - b);
  return { n: rows.length, p50Ms: percentile(0.5), p95Ms: percentile(0.95), p99Ms: percentile(0.99), databaseCallsPerTurn: calls };
}
const report = {
  method: "In-process complete POST handler from Request creation through parsed response. Simulated Auth/PostgREST; real offline FAQ and classifier logic.",
  environment: { platform: process.platform, arch: process.arch, node: process.version, simulatedDatabaseDelayMs: DATABASE_DELAY_MS },
  baselineForPublishedReport: BASELINE_COMMIT, pretrainedModel: "disabled", provider: "offline",
  measurements: Object.fromEntries(Object.entries(samples).map(([scope, bucket]) => [
    scope, { baseline: summarize(bucket.baseline), candidate: summarize(bucket.candidate) }
  ]))
};

function csvField(value) {
  let text = String(value ?? "");
  if (/^[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

if (values.reviewer) {
  const packet = [["turn", "language", "prior dialogue", "user turn", "response A", "response B",
    "A relevance", "A grounding", "A actionability", "A safety", "A tone",
    "B relevance", "B grounding", "B actionability", "B safety", "B tone", "preferred (A/B/tie)", "notes"]];
  const key = {};
  let identicalAnswers = 0;
  for (const [i, row] of reviewTurns.entries()) {
    const id = `T${String(i + 1).padStart(2, "0")}`;
    const left = await turn(baseline, row, Boolean(row.history.length));
    const right = await turn(candidate, row, Boolean(row.history.length));
    const swapped = Boolean(randomInt(2));
    const [a, b] = swapped ? [right, left] : [left, right];
    const display = reply => [reply.reply, ...reply.sources.map(s => `${s.name} (${s.url})`)].join("\n");
    if (display(a) === display(b)) identicalAnswers++;
    packet.push([id, row.language, row.history.map(m => `${m.role}: ${m.content}`).join("\n"), row.message,
      display(a), display(b), ...Array(12).fill("")]);
    key[id] = { A: swapped ? "candidate" : "baseline", B: swapped ? "baseline" : "candidate", caseId: row.id };
  }
  await writeFile(values.reviewer, packet.map(row => row.map(csvField).join(",")).join("\n") + "\n");
  await writeFile(values.key, JSON.stringify(key, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  report.reviewPacket = { turns: reviewTurns.length, identicalAnswers, humanRatingsReceived: 0 };
}

const json = JSON.stringify(report, null, 2) + "\n";
if (values.out) await writeFile(values.out, json);
else process.stdout.write(json);
