import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { CHINA_TOURISM_FAQS, LEGACY_TOURISM_FAQS } from "../../data/china-tourism-faq.js";
import { normalizeQuestion } from "../tourism/faq-matching.js";
import { FAQ_BANK_SIZE, FAQ_ID_PATTERN } from "../knowledge-config.js";
import { hasConfiguredValue } from "../config.js";
import { createSingleFlightCache } from "../infra/single-flight-cache.js";
import { readBoundedJson } from "../infra/bounded-json.js";

const expandedQuestions = new Set(CHINA_TOURISM_FAQS.flatMap(row => [row.question_en, row.question_zh]).map(normalizeQuestion));

export function isExpandedFaqQuestion(message) {
  return process.env.FAQ_BANK_VERSION === "v2" && expandedQuestions.has(normalizeQuestion(message));
}

const productionFaqCache = createSingleFlightCache({ ttlMs: 30000 });

export function validateFaqBank(records, count = FAQ_BANK_SIZE) {
  if (!Array.isArray(records) || records.length !== count) throw new Error(`FAQ bank must contain exactly ${count} records`);
  const ids = new Set();
  const questions = new Set();
  for (const row of records) {
    if (!row || !FAQ_ID_PATTERN.test(row.id) || ids.has(row.id)) throw new Error("Invalid or duplicate FAQ ID");
    ids.add(row.id);
    for (const field of ["category", "question_en", "question_zh", "answer_en", "answer_zh"]) {
      if (typeof row[field] !== "string" || !row[field].trim() || row[field].length > 3000) throw new Error("Invalid FAQ text");
    }
    for (const key of ["question_en", "question_zh"]) {
      if (questions.has(row[key])) throw new Error("Duplicate FAQ question");
      questions.add(row[key]);
    }
    if (!Array.isArray(row.aliases) || row.aliases.some((v) => typeof v !== "string" || v.length > 500)) throw new Error("Invalid FAQ aliases");
    if (!Array.isArray(row.sources) || row.sources.some((s) => !s || typeof s.name !== "string" || !/^https:\/\//.test(s.url))) throw new Error("Invalid FAQ sources");
  }
  for (let i = 1; i <= count; i++) if (!ids.has(`CN${String(i).padStart(3, "0")}`)) throw new Error("Missing FAQ ID");
  return [...records].sort((a, b) => Number(a.id.slice(2)) - Number(b.id.slice(2)));
}

export function readLocalFaqBank(databasePath = resolve(process.cwd(), ".paeleap", "faq.sqlite"), seed = CHINA_TOURISM_FAQS) {
  validateFaqBank(seed, seed.length);
  mkdirSync(dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  try {
    db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS faq_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS tourism_faq (id TEXT PRIMARY KEY, payload TEXT NOT NULL);");
    const fingerprint = createHash("sha256").update(JSON.stringify(seed)).digest("hex");
    // The editable seed is authoritative. Resync atomically when it changes.
    db.exec("BEGIN IMMEDIATE");
    try {
      const version = db.prepare("SELECT value FROM faq_meta WHERE key = 'seed_hash'").get()?.value;
      if (version !== fingerprint || db.prepare("SELECT COUNT(*) AS count FROM tourism_faq").get().count !== seed.length) {
        db.exec("DELETE FROM tourism_faq");
        const insert = db.prepare("INSERT INTO tourism_faq (id, payload) VALUES (?, ?)");
        for (const faq of seed) insert.run(faq.id, JSON.stringify(faq));
        db.prepare("INSERT OR REPLACE INTO faq_meta (key, value) VALUES ('seed_hash', ?)").run(fingerprint);
      }
      db.exec("COMMIT");
    } catch (error) { db.exec("ROLLBACK"); throw error; }
    return validateFaqBank(db.prepare("SELECT payload FROM tourism_faq ORDER BY id").all().map((row) => JSON.parse(row.payload)), seed.length);
  } finally { db.close(); }
}

export async function getFaqBank() {
  const source = process.env.FAQ_BANK_SOURCE || (process.env.NODE_ENV === "production" ? "supabase" : "local");
  if (process.env.NODE_ENV === "production" && source !== "supabase") throw new Error("FAQ database not configured: production requires Supabase");
  const expanded = process.env.FAQ_BANK_VERSION === "v2";
  if (source === "local") {
    const seed = expanded ? CHINA_TOURISM_FAQS : LEGACY_TOURISM_FAQS;
    return readLocalFaqBank(undefined, seed);
  }
  if (source !== "supabase") throw new Error("FAQ_BANK_SOURCE must be local or supabase");
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (![SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY].every(hasConfiguredValue)) throw new Error("FAQ database not configured");
  const url = new URL(SUPABASE_URL);
  if (url.username || url.password || (url.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))) throw new Error("Invalid FAQ database URL");
  url.pathname = expanded ? "/rest/v1/tourism_faq_v2" : "/rest/v1/tourism_faq";
  const readBank = async () => {
    const pageSize = expanded ? 500 : 101;
    const count = expanded ? FAQ_BANK_SIZE : 100;
    const records = [];
    for (let offset = 0; offset <= count; offset += pageSize) {
      const select = "id,category,question_en,question_zh,answer_en,answer_zh,aliases,sources" + (expanded ? ",research" : "");
      url.search = "?select=" + select + "&order=id.asc&limit=" + pageSize + (expanded ? "&offset=" + offset : "");
      const response = await fetch(url, {
        headers: { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` },
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) throw new Error("FAQ database unavailable");
      const page = await readBoundedJson(response, { maxBytes: 4 * 1024 * 1024 });
      if (!Array.isArray(page) || page.length > pageSize) throw new Error("Invalid FAQ database page");
      records.push(...page);
      if (page.length < pageSize) break;
    }
    return validateFaqBank(records, count);
  };
  // Cache only published, non-personal reference material in production.
  // Local/dev and test fetches remain uncached for deterministic iteration.
  return process.env.NODE_ENV === "production"
    ? productionFaqCache.get(expanded ? url.origin + "/v2" : url.origin, readBank)
    : readBank();
}
