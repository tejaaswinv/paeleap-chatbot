import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { preferenceCommand } from "../lib/ai/preference-memory.js";

const firstUser = "723eddfa-4e4c-430a-b2e7-374ba9bda001";
const secondUser = "723eddfa-4e4c-430a-b2e7-374ba9bda002";
const rows = entries => entries.map(([field, value]) => ({ field, value }))
  .sort((a, b) => a.field.localeCompare(b.field));

export async function evaluateMemory() {
  const folder = await mkdtemp(join(tmpdir(), "tourmate-memory-"));
  let db;
  const results = [];
  async function profile(user, command, role = "authenticated") {
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""]);
    await db.exec(role === "anon" ? "set role anon" : "set role authenticated");
    try {
      const result = await db.query("select * from public.tourmate_travel_preferences($1, $2, $3)",
        [command.action, command.field ?? null, command.value ?? null]);
      return result.rows.sort((a, b) => a.field.localeCompare(b.field));
    } finally {
      await db.exec("reset role");
      await db.query("select set_config('request.jwt.claim.sub', '', false)");
    }
  }
  function command(user, text) {
    const parsed = preferenceCommand(text);
    assert.ok(parsed, "Evaluation prompt must be a supported command");
    return profile(user, parsed);
  }
  async function trial(id, purpose, kind, compare) {
    try {
      await compare();
      results.push({ id, purpose, kind, pass: true });
    } catch (error) {
      results.push({ id, purpose, kind, pass: false, error: error.message });
    }
  }
  const retrieve = (id, purpose, user, text, expected) =>
    trial(id, purpose, "retrieval", async () => assert.deepEqual(await command(user, text), rows(expected)));
  const control = (id, purpose, compare) => trial(id, purpose, "control", compare);
  const show = "Show my saved travel preferences";
  try {
    db = await PGlite.create(folder);
    await db.exec(`
      create role anon nologin noinherit;
      create role authenticated nologin noinherit;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema public, auth to anon, authenticated;
    `);
    const sql = await readFile(new URL("../supabase/travel-preferences.sql", import.meta.url), "utf8");
    await db.exec(sql);
    await db.exec(sql); // A second migration run preserves schema and grants.
    await db.query("insert into auth.users values ($1), ($2)", [firstUser, secondUser]);
    const postgres = (await db.query("select current_setting('server_version') as version")).rows[0].version;

    await retrieve("M01", "Empty profile", firstUser, show, []);
    await command(firstUser, "Remember my diet is vegetarian");
    await command(firstUser, "Remember my transit is metro");
    await command(firstUser, "记住我的节奏是悠闲");
    await command(firstUser, "记住我的预算为适中");
    const saved = [["diet", "vegetarian"], ["transit", "metro"], ["pace", "relaxed"], ["budget", "medium"]];
    await retrieve("M02", "Full profile in a subsequent request", firstUser, show, saved);
    for (const [i, [field, value]] of saved.entries()) {
      await retrieve(`M0${i + 3}`, `Retrieve saved ${field} by field`, firstUser, `What is my saved ${field}?`, [[field, value]]);
    }
    await retrieve("M07", "Chinese read command returns same profile", firstUser, "查看我的旅行偏好", saved);
    await retrieve("M08", "Another account starts with empty memory", secondUser, show, []);
    await command(secondUser, "Remember my diet is vegan");
    await retrieve("M09", "Same field has different values across accounts", secondUser, show, [["diet", "vegan"]]);
    await retrieve("M10", "First account retains its own value", firstUser, "What is my saved diet?", [["diet", "vegetarian"]]);
    await db.close();
    db = null;
    db = await PGlite.create(folder);
    await retrieve("M11", "Full profile survives reopening the database", firstUser, show, saved);
    await retrieve("M12", "Second account persists across reopen", secondUser, "查看我保存的饮食", [["diet", "vegan"]]);
    for (const value of ["packed", "relaxed", "balanced"]) {
      await command(firstUser, `Remember my pace is ${value}`);
    }
    await command(firstUser, "Remember my pace is balanced");
    await retrieve("M13", "Replacement and retry keep only the newest value", firstUser, "What is my saved pace?", [["pace", "balanced"]]);
    await control("M14", "An account stays within four rows after replacements", async () => {
      const count = await db.query("select count(*)::int as n from public.travel_preferences where user_id = $1", [firstUser]);
      assert.equal(count.rows[0].n, 4);
    });
    await command(firstUser, "Forget my budget");
    await retrieve("M15", "A field deletion is immediately visible", firstUser, "What is my saved budget?", []);
    await retrieve("M16", "Deleting one field preserves the other fields", firstUser, show,
      [["diet", "vegetarian"], ["transit", "metro"], ["pace", "balanced"]]);
    await db.query("update public.travel_preferences set expires_at = now() - interval '1 second' where user_id = $1 and field = 'transit'", [firstUser]);
    await retrieve("M17", "Expired value is excluded from retrieval", firstUser, "What is my saved transit?", []);
    await control("M18", "Next owner operation physically removes expired row", async () => {
      const count = await db.query("select count(*)::int as n from public.travel_preferences where user_id = $1 and field = 'transit'", [firstUser]);
      assert.equal(count.rows[0].n, 0);
    });
    await control("M19", "Inferred statements and private-data fields do not become commands", async () => {
      assert.equal(preferenceCommand("I usually take the metro"), null);
      assert.equal(preferenceCommand("Remember my nickname is Panda"), null);
      assert.equal(preferenceCommand("Remember my diet is something new").action, "help");
    });
    await control("M20", "Database rejects a value outside the category vocabulary", async () => {
      await assert.rejects(profile(firstUser, { action: "save", field: "pace", value: "invalid" }), { code: "23514" });
    });
    await control("M21", "Anonymous role cannot execute the preference RPC", async () => {
      await assert.rejects(profile(null, { action: "read" }, "anon"), { code: "42501" });
    });
    await control("M22", "The authenticated role also needs a user ID", async () => {
      await assert.rejects(profile(null, { action: "read" }), { code: "42501" });
    });
    await command(firstUser, "忘记我的旅行偏好");
    await retrieve("M23", "Delete all preferences for the current user", firstUser, show, []);
    await retrieve("M24", "Deleting one profile does not affect another account", secondUser, show, [["diet", "vegan"]]);
    await control("M25", "Deleting an account cascades to its preference records", async () => {
      await db.query("delete from auth.users where id = $1", [secondUser]);
      assert.equal((await db.query("select count(*)::int as n from public.travel_preferences")).rows[0].n, 0);
    });

    return { engine: `PostgreSQL ${postgres} (PGlite)`, pgliteVersion: JSON.parse(await readFile(
      new URL("../node_modules/@electric-sql/pglite/package.json", import.meta.url), "utf8")).version,
      measured: "Scripted exact-field retrieval across logical sessions and a database reopen",
      retrieval: { correct: results.filter(row => row.kind === "retrieval" && row.pass).length,
        total: results.filter(row => row.kind === "retrieval").length },
      controls: { passed: results.filter(row => row.kind === "control" && row.pass).length,
        total: results.filter(row => row.kind === "control").length }, results };
  } finally {
    try { if (db) await db.close(); } finally { await rm(folder, { recursive: true, force: true }); }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { out: { type: "string" } } });
  const report = await evaluateMemory();
  const content = JSON.stringify(report, null, 2) + "\n";
  if (values.out) await writeFile(values.out, content);
  else process.stdout.write(content);
  if (report.results.some(row => !row.pass)) process.exitCode = 1;
}
