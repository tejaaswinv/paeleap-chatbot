"use client";

import { useEffect, useRef, useState } from "react";
import MuseumRootShell, { MuseumEntryStatus } from "./museum/MuseumRootShell.jsx";
import useGuideSession from "./useGuideSession.js";
import useTripHistory from "./useTripHistory.js";
import { MUSEUM_GUIDE_ID } from "../lib/museum-guide.js";
import { attachmentPrompt, attachmentTranscript, MAX_ATTACHMENT_MESSAGE } from "../lib/attachments/shared.js";
import { createRemoteTrip } from "../lib/client/trips.js";
import { MAX_MESSAGE_LENGTH, buildChatBody, chatErrorMessage, makeMessageId, parseChatResponse } from "../lib/client/chat.js";

export default function MuseumChatShell() {
  const personaId = MUSEUM_GUIDE_ID;
  const { language, setLanguage, service, profile, persona, authClient, session, setStatusAttempt } = useGuideSession(personaId);
  // Raw files are deliberately excluded from persistent trip/localStorage state.
  const [attachmentDrafts, setAttachmentDrafts] = useState({});
  const [sessionImages, setSessionImages] = useState({});
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const requestsRef = useRef(new Map());
  const personaReady = profile.state === "ready";
  const chatIdentity = !personaReady ? null : session?.user?.id || null;
  const history = useTripHistory(chatIdentity, authClient, personaId);
  const { trips, activeTrip } = history;
  const draft = activeTrip?.draft || "";
  const pending = activeTrip?.pending === true;
  const historyUnavailable = activeTrip?.loaded === false;
  const attachment = attachmentDrafts[activeTrip?.id] || null;
  const attachmentEnabled = persona?.id === "little-de-rabbit" && service.data?.directImageIdentityConfigured === true ||
    persona?.id === MUSEUM_GUIDE_ID && service.data?.attachmentsConfigured === true;
  const messageLimit = attachment ? MAX_ATTACHMENT_MESSAGE : MAX_MESSAGE_LENGTH;

  useEffect(() => { setAttachmentDrafts({}); setSessionImages({}); }, [chatIdentity, personaId]);
  useEffect(() => { setAttachmentBusy(false); }, [activeTrip?.id,chatIdentity,personaId]);
  useEffect(() => {
    const ids = new Set(trips.map(trip=>trip.id));
    setAttachmentDrafts(previous => Object.keys(previous).some(id=>!ids.has(id)) ? Object.fromEntries(Object.entries(previous).filter(([id])=>ids.has(id))) : previous);
  },[trips]);

  useEffect(() => () => {
    for (const controller of requestsRef.current.values()) controller.abort();
    requestsRef.current.clear();
  }, [chatIdentity, personaId]);

  function setError(value) { if (activeTrip) history.updateTrip(activeTrip.id, { error: value }); }

  function changeLanguage(nextLanguage) {
    setLanguage(nextLanguage);
    setError("");
  }

  async function signOut() {
    for (const controller of requestsRef.current.values()) controller.abort();
    requestsRef.current.clear();
    if (authClient) {
      const { error } = await authClient.auth.signOut();
      if (error) throw error;
    }
  }

  async function submitMessage(event, suppliedText) {
    event.preventDefault();
    let message = attachment ? attachmentPrompt(suppliedText ?? draft,language,personaId) : (suppliedText ?? draft).trim();
    if (!personaReady || !activeTrip || historyUnavailable || !message || pending || attachmentBusy || requestsRef.current.has(activeTrip.id) || message.length > messageLimit) return false;
    const tripId = activeTrip.id;
    const selectedFile = attachment;
    const userMessageId = makeMessageId("user");
    if (selectedFile?.type.startsWith("image/")) {
      setSessionImages(previous => Object.fromEntries([...Object.entries(previous), [userMessageId, selectedFile]].slice(-12)));
    }
    const userContent = selectedFile ? attachmentTranscript(message,selectedFile.name,language,personaId) : message;
    let conversationId = activeTrip.conversationId;

    const createdAt = new Date().toISOString();
    history.updateTrip(tripId, (trip) => ({ ...trip, draft: "", error: "", pending: true,
      title: trip.title || message.slice(0, 80), updatedAt: createdAt,
      messages: [...trip.messages, { id: userMessageId, role: "user", content: userContent, fresh: true, createdAt }] }));

    const controller = new AbortController();
    requestsRef.current.set(tripId, controller);
    let timedOut = false;
    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 90000);

    try {
      let token = null;
      {
        const { data } = authClient ? await authClient.auth.getSession() : { data: {} };
        token = data.session?.access_token;
        if (!token) {
          const sessionError = new Error("Missing session");
          sessionError.status = 401;
          throw sessionError;
        }
        if (!conversationId) {
          // Reserve the conversation before inference, so even a stopped
          // response has a known database ID that the visitor can delete.
          conversationId = crypto.randomUUID();
          await createRemoteTrip(authClient, { id: conversationId, userId: data.session.user.id,
            title: message, personaId, personaVersion: persona.version });
          // Persist a server ID only after the database confirms its creation.
          // A failed reservation must not poison this trip's next request.
          history.updateTrip(tripId, { conversationId });
        }
      }
      const headers = selectedFile ? {} : { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      const fields = buildChatBody({message,conversationId,language,personaId});
      let requestBody;
      if (selectedFile) {
        requestBody = new FormData();
        for (const [key,value] of Object.entries(fields)) if(value != null) requestBody.set(key,String(value));
        requestBody.set('file',selectedFile);
      } else requestBody = JSON.stringify(fields);
      controller.signal.throwIfAborted();
      const response = await fetch("/api/chat", {
        method: "POST",
        headers,
        body: requestBody,
        signal: controller.signal
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const requestError = new Error(payload.error || "Chat request failed");
        requestError.status = response.status;
        requestError.serverMessage = payload.error;
        throw requestError;
      }
      const parsed = parseChatResponse(payload);
      if (parsed.persona && parsed.persona.id !== personaId) throw new Error("Mismatched assistant reply");
      if (requestsRef.current.get(tripId) !== controller) return;
      if (selectedFile) setAttachmentDrafts(previous => {const next={...previous}; delete next[tripId]; return next;});
      const repliedAt = new Date().toISOString();
      history.updateTrip(tripId, (trip) => ({ ...trip, conversationId: parsed.conversationId,
        updatedAt: repliedAt, messages: [...trip.messages, {
        id: makeMessageId("assistant"),
        role: "assistant",
        content: parsed.reply,
        sources: parsed.sources,
        safety: parsed.safety,
        ...(parsed.ai ? { ai: parsed.ai } : {}),
        ...(parsed.persona ? { persona: parsed.persona } : {}),
        ...(parsed.faq ? { faq: parsed.faq } : {}),
        createdAt: repliedAt,
        fresh: true
      }] }));
    } catch (requestError) {
      if (requestsRef.current.get(tripId) !== controller) return;
      if (selectedFile) history.updateTrip(tripId, {draft});
      const status = timedOut ? 504 : requestError.status;
      if (requestError.name === "AbortError" && !timedOut) {
        history.updateTrip(tripId, { error: language === "zh" ? "已停止生成回复。" : "Response stopped." });
      } else {
        history.updateTrip(tripId, { error: chatErrorMessage(status, language, requestError.serverMessage, requestError.code) });
      }
      if (status === 401 && authClient) await authClient.auth.signOut();
      if (status === 404) history.updateTrip(tripId, { conversationId: null });
      return false;
    } finally {
      window.clearTimeout(timeout);
      if (requestsRef.current.get(tripId) === controller) {
        requestsRef.current.delete(tripId);
        history.updateTrip(tripId, { pending: false });
      }
    }
  }

  if (!personaReady || persona?.id !== MUSEUM_GUIDE_ID) {
    return <MuseumEntryStatus language={language} failed={profile.state === "error"}
      onRetry={() => setStatusAttempt(attempt => attempt + 1)} />;
  }

  return <MuseumRootShell session={session} authClient={authClient} language={language} onLanguageChange={changeLanguage}
    onSignOut={signOut} isAuthenticated={Boolean(session)} museumTitle={persona?.venue[language]} chatProps={{attachmentEnabled, attachment, attachmentBusy, sessionImages, onAttachmentBusy:setAttachmentBusy, onAttachmentError:setError, onAttachmentChange:file=>setAttachmentDrafts(previous=>({...previous,[activeTrip?.id]:file})),historyItems:trips,activeHistoryId:activeTrip?.id,onSelectHistory:history.selectTrip,onNewHistory:history.newTrip,historyLoading:!history.ready||historyUnavailable,historyError:history.syncFailed,onRetryHistory:history.retrySync,messages:activeTrip?.messages || [],isLoading:pending,error:activeTrip?.error,onSend:personaReady && activeTrip && !historyUnavailable ? text => submitMessage({preventDefault(){}},text) : undefined,maxLength:messageLimit}} />;

}
