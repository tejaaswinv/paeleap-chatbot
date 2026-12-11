import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { personaIdFromSearch, CHINA_TRAVEL_SLUG, DEFAULT_PERSONA_ID, ENTRY_PERSONA_ID } from "../lib/client/personas.js";
import { museumVisitorReply, museumResponseLanguage } from "../lib/ai/museum-visitor.js";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
test("landing has two same-origin guide links and does not send visitors to a different deployment", () => {
  const source = read("components/GuideSelector.jsx");
  assert.match(source, /Travel in China/);
  assert.match(source, /Explore Deshou Palace/);
  assert.ok(source.includes("href: `/?persona=${CHINA_TRAVEL_SLUG}`"));
  assert.ok(source.includes("href: `/?persona=${ENTRY_PERSONA_ID}`"));
  assert.doesNotMatch(source, /href:\s*["']https?:/);
  assert.equal(personaIdFromSearch("?persona=" + CHINA_TRAVEL_SLUG), DEFAULT_PERSONA_ID);
  assert.equal(personaIdFromSearch("?persona=" + ENTRY_PERSONA_ID), ENTRY_PERSONA_ID);
});
test("root selects guide chooser, travel, museum and legacy QR deep links; both guide headers return home", () => {
  const page = read("app/page.jsx");
  assert.match(page, /requested === MUSEUM_GUIDE_ID \|\| \(requested === undefined && artifact !== undefined\)/);
  assert.match(page, /if \(requested !== undefined\) return <ChatShell \/>/);
  assert.match(page, /return <GuideSelector \/>/);
  assert.match(read("components/ChatShell.jsx"), /className="museum-guide-link" href="\/"/);
  assert.match(read("components/museum/MuseumRootShell.jsx"), /className=\{styles.guideLink\} href="\/"/);
});
test("museum-specific visitor guidance cannot claim live reservations or opening hours", () => {
  assert.match(museumVisitorReply("What are the opening hours today?", "en"), /cannot|can’t/i);
  assert.equal(museumResponseLanguage("Please answer in Chinese", "en"), "zh");
  assert.equal(museumVisitorReply("What is the history of this vessel?", "en"), null);
});
