import { museumWebSearchConfigured, museumImageSearchProvider } from '../../../lib/attachments/museum-search.js';
import { museumImageIdentityProvider } from '../../../lib/attachments/image-identify.js';

import { geminiTextEndpoint, groqTextEndpoint, groqVisionConfig, useGroqVision, hasConfiguredValue, localDemoEnabled, mockAiEnabled, resolveAiApiKey, travelPreferencesEnabled } from "../../../lib/config.js";

export const runtime = "nodejs";

export async function GET() {
  const localDemo = localDemoEnabled();
  // Expose active mode without revealing provider credentials.
  // This confirms configuration, NOT that a live provider inference succeeds.
  const aiResponseMode = ["grounded", "generated"].includes(process.env.AI_RESPONSE_MODE) && !localDemo ? process.env.AI_RESPONSE_MODE : "faq";
  const aiConfigured = [process.env.AI_BASE_URL, resolveAiApiKey(), process.env.AI_MODEL].every(hasConfiguredValue);
  const imageIdentityProvider = museumImageIdentityProvider();
  const ready = [process.env.AI_BASE_URL, resolveAiApiKey(), process.env.AI_MODEL,
    process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY].every(hasConfiguredValue) &&
    (process.env.FAQ_BANK_SOURCE || "supabase") === "supabase";
  return Response.json({
    service: "paeleap-tourism-ai",
    status: process.env.NODE_ENV === "production" && !ready ? "unconfigured" : "ok",
    aiConfigured,
    textProvider: aiConfigured ? (geminiTextEndpoint() ? "gemini" : groqTextEndpoint() ? "groq" : null) : null,
    attachmentsConfigured: aiConfigured && (useGroqVision() ? Boolean(groqVisionConfig()) : hasConfiguredValue(process.env.AI_VISION_MODEL)),
    museumWebImageSearchConfigured: museumWebSearchConfigured(),
    museumImageSearchProvider: museumImageSearchProvider(),
    directImageIdentityConfigured: Boolean(imageIdentityProvider),
    imageIdentityProvider,
    supabaseConfigured: [process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, process.env.SUPABASE_SERVICE_ROLE_KEY].every(hasConfiguredValue),
    localDemoMode: localDemo,
    aiMockMode: mockAiEnabled(),
    travelPreferencesEnabled: travelPreferencesEnabled(),
    aiResponseMode,
    aiChatMode: process.env.AI_CHAT_MODE === "generative" && !localDemo ? "generative" : "faq_selector",
    aiApiStyle: ["responses", "chat_completions", "anthropic"].includes(process.env.AI_API_STYLE) ? process.env.AI_API_STYLE : process.env.AI_API_STYLE ? "invalid" : "responses",
    // Configuration only, not a database/provider health check.
    faqBank: { source: process.env.FAQ_BANK_SOURCE || (process.env.NODE_ENV === "production" ? "supabase" : "local"), expectedCount: process.env.FAQ_BANK_VERSION === "v2" ? 1000 : 100,
      matchingMode: mockAiEnabled() ? "offline" : "ai" }
  }, { status: process.env.NODE_ENV === "production" && !ready ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
