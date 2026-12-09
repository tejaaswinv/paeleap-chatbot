"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "../lib/client/supabase.js";
import { parsePublicPersona } from "../lib/client/personas.js";

export default function useGuideSession(personaId) {
  const [language, setLanguage] = useState("en");
  const [service, setService] = useState({ state: "loading", data: null });
  const [statusAttempt, setStatusAttempt] = useState(0);
  const [profile, setProfile] = useState({ state: "loading", data: null });
  const [authClient, setAuthClient] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession] = useState(null);
  const persona = profile.data;

  useEffect(() => {
    if (!personaId) return undefined;
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    setProfile({ state: "loading", data: null });
    fetch(`/api/personas?id=${encodeURIComponent(personaId)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Assistant unavailable");
        const payload = await response.json();
        const next = parsePublicPersona(payload.persona);
        if (next.id !== personaId) throw new Error("Mismatched assistant profile");
        if (active) setProfile({ state: "ready", data: next });
      })
      .catch(() => { if (active) setProfile({ state: "error", data: null }); })
      .finally(() => window.clearTimeout(timeout));
    return () => { active = false; window.clearTimeout(timeout); controller.abort(); };
  }, [personaId, statusAttempt]);

  useEffect(() => {
    if (persona) document.title = `${persona.name[language]} · ${persona.venue[language]}`;
  }, [persona, language]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("paeleap.language");
      if (saved === "zh") setLanguage("zh");
    } catch { /* The chat can run when browser storage is disabled. */ }
  }, []);

  useEffect(() => {
    try { window.localStorage.setItem("paeleap.language", language); } catch { /* Optional preference. */ }
    document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
  }, [language]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    setService({ state: "loading", data: null });
    fetch("/api/status", { cache: "no-store", signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Status unavailable");
        return response.json();
      })
      .then((data) => {
        if (data?.service !== "paeleap-tourism-ai") throw new Error("Invalid service status");
        if (active) setService({ state: "ready", data });
      })
      .catch(() => {
        if (active) setService({ state: "error", data: null });
      })
      .finally(() => window.clearTimeout(timeout));
    return () => { active = false; window.clearTimeout(timeout); controller.abort(); };
  }, [statusAttempt]);

  useEffect(() => {
    let active = true;
    let client;
    try { client = getSupabaseBrowserClient(); } catch { client = null; }
    setAuthClient(client);
    if (!client) {
      setAuthReady(true);
      return undefined;
    }
    client.auth.getSession()
      .then(({ data }) => { if (active) setSession(data.session || null); })
      .catch(() => { if (active) setSession(null); })
      .finally(() => { if (active) setAuthReady(true); });
    const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession || null);
      setAuthReady(true);
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);

  return { language, setLanguage, service, profile, setProfile, persona, authClient, authReady, session, setStatusAttempt };
}
