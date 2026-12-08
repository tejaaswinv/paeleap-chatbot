import { classifyInput, classifyPersonaInput, validateOutput } from "../../../lib/ai/safety.js";
import { assessDialogue } from "../../../lib/ai/dialogue-assessment.js";
import { emotionOpening, questionAfterEmotion } from "../../../lib/ai/emotion.js";
import { preferenceCommand, preferenceReply } from "../../../lib/ai/preference-memory.js";
import { selectFaq, sanitizeFaqHistory } from "../../../lib/ai/provider.js";
import { getFaqBank } from "../../../lib/db/faq.js";
import { tourismOnlyReply, matchFaqOffline } from "../../../lib/tourism/faq-matching.js";
import { authenticate, ensureConversation, getRecentMessages, storeExchange, consumeQuota, updateTravelPreferences } from "../../../lib/db/supabase.js";
import { localDemoEnabled, mockAiEnabled, travelPreferencesEnabled } from "../../../lib/config.js";
import { generateGroundedReply, renderEvidenceReply } from "../../../lib/ai/generate.js";
import { aiFailureCode } from "../../../lib/ai/diagnostics.js";
import { createChatTrace } from "../../../lib/infra/chat-telemetry.js";
import { buildTrustPassport } from "../../../lib/ai/trust-passport.js";
import { socialReply } from "../../../lib/ai/conversation-intents.js";
import { scamPreventionReply } from "../../../lib/ai/scam-shield.js";
import { resolveTravelFollowup } from "../../../lib/ai/followups.js";
import { resolveConfirmation } from "../../../lib/ai/confirmations.js";
import { matchTravelTool, runTravelTool } from "../../../lib/ai/travel-tools.js";
import { reviewedPlanningRecords } from "../../../lib/tourism/evidence-fallback.js";
import { generateTourismReply } from "../../../lib/ai/tourism-generation.js";
import { DEFAULT_PERSONA_ID, publicPersona, resolvePersona, personaKnowledge } from "../../../lib/personas/index.js";

export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY_CHARACTERS = 6000;
// Keep the existing character contract for bilingual clients, but stop reading
// untrusted streams before allocating an arbitrarily large string.
const MAX_BODY_BYTES = MAX_BODY_CHARACTERS * 4;
const demoCounts = new Map();
const demoConversations = new Map();

function json(body, status = 200, extraHeaders = {}) {
  return Response.json(body, { status, headers: {
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extraHeaders
  } });
}

class PayloadError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function boundedBodyText(request) {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > MAX_BODY_BYTES) {
    throw new PayloadError("Request too large", 413);
  }
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) throw new PayloadError("Request too large", 413);
      text += decoder.decode(value, { stream: true });
      if (text.length > MAX_BODY_CHARACTERS) throw new PayloadError("Request too large", 413);
    }
    text += decoder.decode();
    if (text.length > MAX_BODY_CHARACTERS) throw new PayloadError("Request too large", 413);
    return text;
  } catch (error) {
    // Stop pulling additional chunks even when Content-Length was absent or false.
    try { await reader.cancel(); } catch { /* closing a failed stream is best effort */ }
    if (error instanceof PayloadError) throw error;
    throw new PayloadError("Invalid request body", 400);
  } finally { reader.releaseLock(); }
}

function takeDemoSlot() {
  const bucket = Math.floor(Date.now() / 60000);
  // Local-development-only in-memory limiter; production uses atomic PostgreSQL quota.
  const record = demoCounts.get(bucket) ?? 0;
  if (record >= 6) return false;
  demoCounts.clear();
  demoCounts.set(bucket, record + 1);
  return true;
}

function localHistory(value) {
  if (!Array.isArray(value)) return [];
  // Browser history is permitted only in local mode and cannot add system roles.
  const history = value.slice(-12).filter((message) => message &&
    ["user", "assistant"].includes(message.role) && typeof message.content === "string")
    .map(({ role, content }) => ({ role, content: content.slice(0, 1500) }));
  return JSON.stringify(history).length <= 2100 ? history : [];
}

export async function POST(request) {
  const trace = createChatTrace();
  const respond = (body, status = 200) => json(body, status, trace.headers());
  try {
    const bodyText = await boundedBodyText(request);
    let body;
    try { body = JSON.parse(bodyText); } catch { return respond({ error: "Malformed JSON" }, 400); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return respond({ error: "Invalid payload" }, 400);

    const language = body.language === "zh" ? "zh" : body.language === "en" || body.language == null ? "en" : null;
    if (!language) return respond({ error: "Language must be en or zh" }, 400);
    const personaId = body.personaId ?? DEFAULT_PERSONA_ID;
    if (typeof personaId !== "string" || !/^[a-z][a-z0-9-]{1,63}$/.test(personaId)) {
      return respond({ error: "Invalid personaId" }, 400);
    }
    let classified = classifyInput(body.message, language);
    if (classified.status === "invalid") return respond({ error: "Message must be 1–1500 characters" }, 400);
    if (body.conversationId != null && (typeof body.conversationId !== "string" || !UUID.test(body.conversationId))) {
      return respond({ error: "conversationId must be a UUID or omitted" }, 400);
    }

    const demo = localDemoEnabled();
    const memoryCommand = personaId === DEFAULT_PERSONA_ID ? preferenceCommand(body.message) : null;
    let user = null;
    let conversationId = body.conversationId || null;
    let history = [];
    let persona;
    if (demo) {
      if (!takeDemoSlot()) return respond({ error: "Rate limit exceeded" }, 429);
      persona = await resolvePersona(personaId);
      if (!persona) return respond({ error: "Persona not found" }, 404);
      conversationId ||= crypto.randomUUID();
      const now = Date.now();
      for (const [id, record] of demoConversations) {
        if (now - record.updatedAt > 30 * 60 * 1000) demoConversations.delete(id);
      }
      const record = demoConversations.get(conversationId);
      if (record && (record.personaId !== persona.id || record.personaVersion !== persona.version)) {
        return respond({ error: "Persona changed. Start a new conversation." }, 409);
      }
      // Do not import an arbitrary visitor's history into a custom museum.
      history = record?.messages || (personaId === DEFAULT_PERSONA_ID ? localHistory(body.history) : []);
    } else {
      const bearer = request.headers.get("authorization")?.match(/^Bearer[ \t]+([^\s]+)$/i)?.[1];
      if (!bearer) return respond({ error: "Authentication required" }, 401);
      if (bearer.length > 8192) return respond({ error: "Invalid session" }, 401);
      user = await authenticate(bearer);
      if (!user) return respond({ error: "Invalid session" }, 401);
      if (!await consumeQuota(user.id)) return respond({ error: "Rate limit exceeded" }, 429);
      persona = await resolvePersona(personaId);
      if (!persona) return respond({ error: "Persona not found" }, 404);
      const binding = { id: persona.id, version: persona.version };
      const ownedId = conversationId ? await ensureConversation(user, conversationId, "") : null;
      if (conversationId && !ownedId) return respond({ error: "Conversation not found" }, 404);
      conversationId = await ensureConversation(user, conversationId,
        memoryCommand ? "Travel preferences" : body.message.trim(), binding);
      if (ownedId && !conversationId) return respond({ error: "Persona changed. Start a new conversation." }, 409);
      if (!conversationId) return respond({ error: "Conversation not found" }, 404);
      // New conversations have no prior messages. Existing chats retain the
      // same bounded context, except explicit preference operations.
      if (ownedId && !memoryCommand) history = await getRecentMessages(user, conversationId);
    }

    if (["allowed", "redirected"].includes(classified.status)) {
      classified = classifyPersonaInput(body.message, language, history, persona, classified);
    }
    if (memoryCommand && classified.status === "allowed") {
      const enabled = travelPreferencesEnabled() && Boolean(user);
      let records = null;
      if (enabled && memoryCommand.action !== "help") {
        try {
          records = await updateTravelPreferences(user, memoryCommand);
        } catch {
          trace.degraded("travel_preferences", "PREFERENCE_STORE_UNAVAILABLE");
        }
      }
      const mode = "travel_preferences";
      return respond({ reply: preferenceReply(memoryCommand, language, { enabled, records }),
        conversationId, sources: [], safety: { status: "allowed" },
        persona: publicPersona(persona), ai: { mode },
        trust: buildTrustPassport({ status: "allowed", mode, personaVersion: persona.version }) });
    }
    const assessment = await assessDialogue(body.message, language, classified, {
      onDegraded: () => trace.degraded("dialogue_model", "DIALOGUE_MODEL_UNAVAILABLE")
    });
    classified = assessment.decision;
    if (persona.id !== DEFAULT_PERSONA_ID) persona = { ...persona, knowledge: personaKnowledge(persona) };

    let faq = null;
    let providerDegraded = false;
    let providerErrorCode = null;
    let generationUsed = false;
    let generationMode = null;
    let generationSources = [];
    let verified = { reply: classified.reply, status: classified.status };
    let responseReason = classified.status === "redirected" ? "out_of_scope" : null;
    const generativeTourMate = persona.id === DEFAULT_PERSONA_ID && !demo && !mockAiEnabled() &&
      process.env.AI_CHAT_MODE === "generative";
    const identityQuestion = /^(?:who are you|what is your name|你是谁|你是誰|你叫什么名字|你叫什麼名字)[?？!！。\s]*$/i.test(body.message.trim());
    const personaIdentity = classified.status === "allowed" && persona.id !== DEFAULT_PERSONA_ID && identityQuestion;
    const social = classified.status === "allowed" && !personaIdentity && !generativeTourMate
      ? socialReply(body.message.trim(), language, persona) : null;
    const scam = classified.status === "allowed" && !personaIdentity && !social
      ? scamPreventionReply(body.message.trim(), language) : null;
    const quickToolId = classified.status === "allowed" && persona.id === DEFAULT_PERSONA_ID &&
      !personaIdentity && !social && !scam ? matchTravelTool(body.message.trim()) : null;
    const followup = classified.status === "allowed" && persona.id === DEFAULT_PERSONA_ID &&
      !personaIdentity && !social && !scam && !quickToolId && !generativeTourMate
      ? (resolveConfirmation(body.message.trim(), history, language) || resolveTravelFollowup(body.message.trim(), history, language)) : null;
    if (personaIdentity) {
      // Identity is public administrator data, never a visitor/model-authored role.
      verified = { reply: persona.greeting[language], status: "allowed" };
    } else if (social) {
      // Standalone greetings and short social turns need no fact retrieval.
      // Safety classification ran first, and the server owns the response.
      verified = { reply: social.reply, status: "allowed" };
    } else if (scam) {
      // Static preventive guidance: never echo or "verify" user-provided links.
      verified = { reply: scam.reply, status: "allowed" };
    } else if (quickToolId) {
      const faqs = ["trip_brief", "vegetarian_card"].includes(quickToolId)
        ? [] : await getFaqBank();
      const tool = runTravelTool(quickToolId, { history, language, faqs });
      if (tool) {
        verified = { reply: tool.reply, status: tool.status };
        generationUsed = true; // Only authored tool text and reviewed sources.
        generationMode = tool.mode;
        generationSources = tool.sources;
      } else {
        verified = { reply: language === "zh"
          ? "当前旅行资料不足以生成此卡片，请查看官方参考资料。"
          : "The reviewed travel bank cannot populate this tool yet. Please consult official references.", status: "redirected" };
        responseReason = "unanswered";
      }
    } else if (followup) {
      if (followup.kind === "clarification") {
        verified = { reply: followup.reply, status: "redirected" };
        responseReason = followup.reason;
      } else {
        // The follow-up's subject was read only from a recent safe USER turn;
        // the answer remains the exact, reviewed GENERAL FAQ, not a fabricated
        // place-specific price, opening time, reservation or access guarantee.
        const faqs = await getFaqBank();
        faq = faqs.find(row => row.question_en === followup.question) || null;
        if (faq) {
          verified = validateOutput(faq[language === "zh" ? "answer_zh" : "answer_en"], language);
        } else {
          verified = { reply: language === "zh"
            ? "现有资料无法可靠回答这个后续问题，请通过景点官方渠道核实。"
            : "The reviewed travel notes cannot reliably answer this follow-up. Please verify with the attraction's official channel.", status: "redirected" };
          responseReason = "unanswered";
        }
      }
    } else if (classified.status === "allowed") {
      const faqs = persona.id === DEFAULT_PERSONA_ID ? await getFaqBank() : persona.knowledge;
      const planningRecords = persona.id === DEFAULT_PERSONA_ID ? reviewedPlanningRecords(body.message, faqs) : [];
      if (!generativeTourMate && planningRecords.length) {
        verified = { reply: renderEvidenceReply(planningRecords, language, persona), status: "allowed" };
        generationUsed = true;
        generationMode = "curated_evidence";
        generationSources = [...new Map(planningRecords.flatMap(record => record.sources || []).map(source => [source.url, source])).values()];
      }
      const groundedMode = (generativeTourMate || process.env.AI_RESPONSE_MODE === "grounded" || persona.id !== DEFAULT_PERSONA_ID) && !demo && !mockAiEnabled();
      if (groundedMode && !generationUsed) {
        try {
          const generated = generativeTourMate
            ? await generateTourismReply({ message: body.message.trim(), language, history, faqs })
            : await generateGroundedReply({ message: body.message.trim(), language, history, faqs, persona });
          verified = { reply: generated.reply, status: generated.status };
          generationSources = generated.sources;
          generationUsed = true;
          generationMode = generated.mode;
          responseReason = generated.status === "redirected" ? "unanswered" : null;
        } catch (error) {
          // Never turn raw upstream errors into user-visible text.
          providerDegraded = true;
          providerErrorCode = aiFailureCode(error);
          trace.degraded(generativeTourMate ? "tourism_generation" : "evidence_selection", providerErrorCode);
        }
      }
      if (!generationUsed) {
        const question = questionAfterEmotion(body.message, language);
        let selection;
        try {
          // Grounded generation failure uses the deterministic matcher directly;
          // do not repeatedly call a failed provider during the same request.
          selection = providerDegraded || persona.id !== DEFAULT_PERSONA_ID ? matchFaqOffline(question, faqs, sanitizeFaqHistory(history), { allowReviewedTopics: persona.id !== DEFAULT_PERSONA_ID })
            : await selectFaq({ message: question, language, history, faqs });
        } catch (error) {
          providerDegraded = true;
          providerErrorCode = aiFailureCode(error);
          trace.degraded("faq_selection", providerErrorCode);
          selection = matchFaqOffline(question, faqs, sanitizeFaqHistory(history), { allowReviewedTopics: persona.id !== DEFAULT_PERSONA_ID });
        }
        faq = selection ? faqs.find((item) => item.id === selection.faqId) : null;
        responseReason = faq ? null : providerDegraded ? "provider_unavailable" : "unanswered";
        verified = faq ? (persona.id === DEFAULT_PERSONA_ID ? validateOutput(faq[language === "zh" ? "answer_zh" : "answer_en"], language)
          : { reply: renderEvidenceReply([faq], language, persona), status: "allowed" })
          : { reply: providerDegraded
            ? (language === "zh" ? "AI生成服务暂时不可用，请稍后重试。" : "AI generation is temporarily unavailable. Please try again later.")
            : persona.id === DEFAULT_PERSONA_ID ? tourismOnlyReply(language)
            : language === "zh" ? `我只能协助${persona.venue.zh}的参观及相关安全问题。现有资料不足以回答这个问题，请咨询场馆工作人员。`
            : `I can help with visiting ${persona.venue.en} and related safe questions. The approved knowledge does not answer this question; please ask venue staff.`, status: "redirected" };
      }
    }
    const status = verified.status;
    if (status === "allowed" && !personaIdentity && !social && !scam && !quickToolId) {
      const opening = emotionOpening(assessment.emotion, language);
      if (opening && verified.reply.length + opening.length + 2 <= 6000) {
        verified.reply = opening + "\n\n" + verified.reply;
      }
    }
    const sources = status === "allowed" ? (generationUsed ? generationSources : (faq?.sources || [])) : [];
    if (!demo && !memoryCommand) {
      await storeExchange(user, conversationId, body.message.trim(), verified.reply, { id: persona.id, version: persona.version });
    } else if (demo && !memoryCommand) {
      if (!demoConversations.has(conversationId) && demoConversations.size >= 100) {
        demoConversations.delete(demoConversations.keys().next().value);
      }
      demoConversations.set(conversationId, {
        updatedAt: Date.now(),
        personaId: persona.id, personaVersion: persona.version,
        messages: [...history,
          { role: "user", content: body.message.trim() },
          { role: "assistant", content: verified.reply.slice(0, 6000) }
        ].slice(-12)
      });
    }
    const answerMode = personaIdentity ? "persona_identity" : social ? "conversation_support"
      : scam ? "scam_prevention" : followup?.kind === "reviewed_faq" && faq ? "contextual_faq"
      : generationUsed ? generationMode : providerDegraded ? "curated_faq_fallback" : "curated_faq";
    const trust = buildTrustPassport({
      status, mode: answerMode, sources, personaVersion: persona.version, providerDegraded
    });
    return respond({ reply: verified.reply, conversationId, sources,
      safety: { status, ...(status === "redirected" && responseReason ? { reason: responseReason } : {}) },
      persona: publicPersona(persona), trust,
      assessment: { model: assessment.model, emotionSource: assessment.emotionSource },
      ai: { mode: answerMode,
        ...(providerDegraded ? { errorCode: providerErrorCode || "UPSTREAM_UNKNOWN" } : {}) },
      ...(status === "allowed" && faq ? { faq: { id: faq.id, question: faq[language === "zh" ? "question_zh" : "question_en"], category: faq.category } } : {}) });
  } catch (error) {
    if (error instanceof PayloadError) return respond({ error: error.message }, error.status);
    // Never return raw upstream response bodies, database errors, or credentials to clients.
    const message = error instanceof Error ? error.message : "";
    const kind = /not configured/.test(message) ? "configuration"
      : /AbortError|TimeoutError/.test(error?.name || "") ? "timeout"
      : /AI provider returned|Empty or invalid AI/.test(message) ? "provider" : "internal";
    // Error messages may embed URLs, SQL, user text or bearer tokens. Log only
    // a fixed, allowlisted category; never the exception, stack or raw message.
    trace.failed(kind);
    if (kind === "configuration") return respond({ error: "Backend not configured" }, 503);
    if (kind === "timeout") return respond({ error: "Request timed out" }, 504);
    if (kind === "provider") return respond({ error: "AI service unavailable" }, 502);
    return respond({ error: "Chat request could not be completed" }, 503);
  }
}
