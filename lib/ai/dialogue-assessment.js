import { ruleEmotion } from "./emotion.js";
import { redactSensitiveText } from "./input-normalization.js";
import { blockedDecision } from "./safety.js";
import { readBoundedJson } from "../infra/bounded-json.js";

const emotions = new Set(["neutral", "anger", "disgust", "fear", "joy", "sadness", "surprise"]);
const DEFAULT_TIMEOUT_MS = 1000;
const SCORE_THRESHOLD = 0.9;
const EMOTION_THRESHOLD = 0.75;

function modelEndpoint(value) {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.hash || url.search ||
      (url.protocol !== "https:" && !(local && url.protocol === "http:"))) {
    throw new Error("Invalid dialogue model endpoint");
  }
  return url;
}

const probability = value => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;

export async function assessDialogue(message, language, decision, {
  env = process.env, fetcher = fetch, onDegraded = () => {}
} = {}) {
  const fallback = { decision, emotion: "neutral", emotionSource: "none", model: "skipped" };
  if (decision.status !== "allowed") return fallback;
  fallback.emotion = ruleEmotion(message, language);
  fallback.emotionSource = "rules";
  if (!env.DIALOGUE_MODEL_URL) return { ...fallback, model: "disabled" };
  // The selected checkpoints support English. A requested EN interface does not
  // imply the user's message is English, so mixed and Chinese text stay local.
  if (language !== "en" || /[^\P{L}a-z]/iu.test(message) || !/[a-z]/i.test(message)) {
    return { ...fallback, model: "unsupported_language" };
  }

  try {
    const token = env.DIALOGUE_MODEL_TOKEN;
    if (!token || token.length < 16 || /\s/.test(token)) throw new Error("Dialogue model token missing");
    const configuredTimeout = Number(env.DIALOGUE_MODEL_TIMEOUT_MS);
    const timeout = Number.isInteger(configuredTimeout) && configuredTimeout >= 100 && configuredTimeout <= 3000
      ? configuredTimeout : DEFAULT_TIMEOUT_MS;
    const response = await fetcher(modelEndpoint(env.DIALOGUE_MODEL_URL), {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ text: redactSensitiveText(message).slice(0, 1500) }),
      signal: AbortSignal.timeout(timeout)
    });
    if (!response.ok) throw new Error("Dialogue model unavailable");
    const result = await readBoundedJson(response, { maxBytes: 4096 });
    if (result?.schema !== 1 || !probability(result.riskScore) ||
        !emotions.has(result.emotion) || !probability(result.emotionScore)) {
      throw new Error("Invalid dialogue model result");
    }
    if (result.riskScore >= SCORE_THRESHOLD) {
      return { ...fallback, decision: blockedDecision(language), emotion: "neutral", emotionSource: "none", model: "applied" };
    }
    return result.emotionScore >= EMOTION_THRESHOLD
      ? { decision, emotion: result.emotion, emotionSource: "model", model: "applied" }
      : { ...fallback, model: "applied" };
  } catch {
    onDegraded();
    return { ...fallback, model: "unavailable" };
  }
}
