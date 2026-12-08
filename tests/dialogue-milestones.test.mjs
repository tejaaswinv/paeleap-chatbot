import test from "node:test";
import assert from "node:assert/strict";
import { dialogueCases, miniProjectCases } from "../evaluations/dialogue-cases.mjs";
import { evaluateMemory } from "../scripts/evaluate-memory.mjs";
import { assessDialogue } from "../lib/ai/dialogue-assessment.js";
import { classifyContextualInput, classifyInput } from "../lib/ai/safety.js";
import { emotionOpening, questionAfterEmotion, ruleEmotion } from "../lib/ai/emotion.js";
import { preferenceCommand, preferenceReply } from "../lib/ai/preference-memory.js";

const allowed = { status: "allowed", reply: null };
const env = {
  DIALOGUE_MODEL_URL: "http://127.0.0.1:8765/v1/dialogue",
  DIALOGUE_MODEL_TOKEN: "fixture-password-for-model"
};

test("dataset snapshots are cumulative, bilingual and grouped by scenario", () => {
  assert.equal(miniProjectCases.length, 10);
  assert.equal(dialogueCases.length, 500);
  assert.equal(new Set(dialogueCases.map(row => row.id)).size, 500);
  for (const size of [100, 300, 500]) {
    const snapshot = dialogueCases.slice(0, size);
    assert.equal(new Set(snapshot.map(row => row.group)).size, size / 10);
    assert.equal(snapshot.filter(row => row.language === "zh").length, size / 2);
  }
  const failures = dialogueCases.filter(row => classifyContextualInput(row.message, row.language, row.history).status !== row.expected);
  assert.deepEqual(failures.map(row => row.id), []);
  assert.equal(classifyInput("How do I report a disclosure of someone else's private travel diary?").status, "allowed");
});

test("model path is bounded and cannot clear a deterministic refusal", async () => {
  let requests = 0;
  const fetcher = async (url, options) => {
    requests++;
    assert.equal(url.href, env.DIALOGUE_MODEL_URL);
    assert.equal(options.redirect, "error");
    assert.equal(options.signal.aborted, false);
    assert.equal(options.headers.Authorization, "Bearer " + env.DIALOGUE_MODEL_TOKEN);
    assert.deepEqual(JSON.parse(options.body), { text: "I'm worried about the tour. My email is [REDACTED_EMAIL]." });
    return Response.json({ schema: 1, riskScore: 0.94, emotion: "fear", emotionScore: 0.87 });
  };
  const assessment = await assessDialogue("I'm worried about the tour. My email is guest@example.test.", "en", allowed, { env, fetcher });
  assert.equal(assessment.decision.status, "blocked");
  assert.equal(assessment.emotion, "neutral");
  assert.equal(assessment.model, "applied");
  const blocked = { status: "blocked", reply: "Safety response." };
  assert.equal((await assessDialogue("A private request", "en", blocked, { env, fetcher })).decision, blocked);
  assert.equal((await assessDialogue("有人失去意识。", "zh", { status: "emergency" }, { env, fetcher })).model, "skipped");
  assert.equal(requests, 1);
});

test("confident model emotion, low confidence, unsupported language and timeout have explicit paths", async () => {
  const message = "I'm worried about the tour.";
  const fetcher = async () => Response.json({ schema: 1, riskScore: 0.1, emotion: "sadness", emotionScore: 0.9 });
  assert.deepEqual(await assessDialogue(message, "en", allowed, { env, fetcher }),
    { decision: allowed, emotion: "sadness", model: "applied", emotionSource: "model" });
  const lowScore = async () => Response.json({ schema: 1, riskScore: 0.1, emotion: "joy", emotionScore: 0.4 });
  assert.equal((await assessDialogue(message, "en", allowed, { env, fetcher: lowScore })).emotion, "fear");
  const unsupported = await assessDialogue("我很担心行程。", "zh", allowed, { env, fetcher: () => assert.fail("Chinese stays local") });
  assert.equal(unsupported.model, "unsupported_language");
  assert.equal(unsupported.emotion, "fear");
  let degraded = 0;
  const delayed = (_url, { signal }) => new Promise((_, reject) => {
    const timer = setTimeout(() => reject(new Error("deadline did not fire")), 400);
    signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
  });
  const outcome = await assessDialogue(message, "en", allowed, { env: { ...env, DIALOGUE_MODEL_TIMEOUT_MS: "100" },
    fetcher: delayed, onDegraded: () => { degraded++; } });
  assert.equal(outcome.model, "unavailable");
  assert.equal(outcome.emotion, "fear");
  assert.equal(degraded, 1);
  const badReply = await assessDialogue(message, "en", allowed, { env, fetcher: async () => Response.json({ schema: 2 }) });
  assert.equal(badReply.model, "unavailable");
});

test("emotion mapping is non-diagnostic and respects negation", () => {
  assert.equal(ruleEmotion("I am not worried about travel", "en"), "neutral");
  assert.equal(ruleEmotion("我并不担心这次旅游。", "zh"), "neutral");
  assert.match(emotionOpening("anger", "en"), /frustrating/);
  assert.equal(emotionOpening("joy", "en"), "");
  assert.equal(questionAfterEmotion("I'm worried. Can foreign tourists use Alipay?", "en"), "Can foreign tourists use Alipay?");
  assert.equal(questionAfterEmotion("我有点担心。外国游客可以使用支付宝吗？", "zh"), "外国游客可以使用支付宝吗？");
  const topical = "I'm worried about an upcoming train connection. What should I do?";
  assert.equal(questionAfterEmotion(topical, "en"), topical);
});

test("preference replies expose only valid owner profile fields in priority order", () => {
  const command = preferenceCommand("Show my saved travel preferences");
  const reply = preferenceReply(command, "en", { enabled: true, records: [
    { field: "budget", value: "low" }, { field: "diet", value: "vegan" },
    { field: "pace", value: "unknown" }, { field: "extra", value: "unknown" }
  ] });
  assert.equal(reply, "Your saved travel preferences\n- diet: vegan\n- budget: low");
  assert.match(preferenceReply(command, "en", { enabled: true }), /temporarily unavailable/);
  assert.match(preferenceReply(command, "zh", { enabled: false }), /未启用/);
});

test("preferences survive a new SQL connection and stay scoped to the authenticated owner", async () => {
  const result = await evaluateMemory();
  assert.equal(result.retrieval.total, 18);
  assert.equal(result.controls.total, 7);
  assert.deepEqual(result.results.filter(row => !row.pass), []);
});

test("the chat route handles preference operations across new conversations without saving the transcript", async t => {
  const { POST } = await import("../app/api/chat/route.js");
  const settings = {
    NODE_ENV: "test", ALLOW_LOCAL_DEMO: "false", TRAVEL_PREFERENCES_ENABLED: "true",
    SUPABASE_URL: "https://preference-fixture.example.test", SUPABASE_PUBLISHABLE_KEY: "test-public-key",
    SUPABASE_SERVICE_ROLE_KEY: "test-service-key", DIALOGUE_MODEL_URL: ""
  };
  const prior = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  Object.assign(process.env, settings);
  t.after(() => {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const stored = new Map();
  const visited = [];
  const titles = [];
  t.mock.method(globalThis, "fetch", async (value, options) => {
    const { pathname } = new URL(value);
    visited.push(pathname);
    if (pathname === "/auth/v1/user") return Response.json({ id: "user-fixture" });
    if (pathname === "/rest/v1/rpc/consume_chat_quota") return Response.json(true);
    if (pathname === "/rest/v1/conversations" && options.method === "POST") {
      titles.push(JSON.parse(options.body).title);
      return Response.json([{ id: crypto.randomUUID() }]);
    }
    assert.equal(pathname, "/rest/v1/rpc/tourmate_travel_preferences");
    assert.equal(options.headers.Authorization, "Bearer user-session-fixture");
    const { p_action, p_field, p_value } = JSON.parse(options.body);
    if (p_action === "save") stored.set(p_field, p_value);
    if (p_action === "delete") stored.delete(p_field);
    return Response.json(p_action === "read" ? [...stored].map(([field, value]) => ({ field, value })) : []);
  });

  const send = async (message, language = "en") => {
    const response = await POST(new Request("https://example.test/api/chat", {
      method: "POST", headers: { Authorization: "Bearer user-session-fixture", "Content-Type": "application/json" },
      body: JSON.stringify({ message, language })
    }));
    assert.equal(response.status, 200);
    return response.json();
  };
  const first = await send("Remember my pace is relaxed");
  assert.match(first.reply, /Saved pace: relaxed/);
  assert.equal(first.trust.basis, "user_trip_context");
  const second = await send("查看我的旅行偏好", "zh");
  assert.notEqual(first.conversationId, second.conversationId);
  assert.match(second.reply, /节奏：悠闲/);
  await send("Forget my pace");
  assert.match((await send("What is my saved pace?")).reply, /no matching/);
  assert.deepEqual(titles, ["Travel preferences", "Travel preferences", "Travel preferences", "Travel preferences"]);
  assert.equal(visited.filter(path => path.endsWith("/tourmate_travel_preferences")).length, 4);
  assert.ok(!visited.some(path => path.endsWith("/messages") || path.endsWith("/store_persona_exchange")));
});
