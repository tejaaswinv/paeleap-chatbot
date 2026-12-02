import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {TOOL_IDS,PACKING_ITEMS,moneyMinor,budgetSummary,daysUntil,chinaDate,formatClock,searchPhrases,searchConversation,convertUnit,makeCalendarEvent,validDate,cleanLabel} from "../lib/client/travel-toolkit.js";
test("toolkit has nine distinct working feature IDs",()=>{assert.equal(TOOL_IDS.length,9);assert.equal(new Set(TOOL_IDS).size,9)});
test("expense calculations use integer minor units and reject invalid values",()=>{
 assert.equal(moneyMinor("12.30"),1230);assert.equal(moneyMinor("0.01"),1);
 for(const s of ["","-1","1.234","1e3","1000001","NaN","Infinity"])assert.equal(moneyMinor(s),null);
 assert.deepEqual(budgetSummary(1000,[{minor:700},{minor:400}]),{spent:1100,remaining:-100});
 assert.deepEqual(budgetSummary(null,[]),{spent:0,remaining:null});
});
test("packing has unique bilingual essentials and labels are bounded",()=>{assert.equal(new Set(PACKING_ITEMS.map(p=>p[0])).size,PACKING_ITEMS.length);assert.ok(PACKING_ITEMS.every(p=>p.length===3));assert.equal(cleanLabel(" a\nb ",3),"a b");assert.equal(cleanLabel("x".repeat(150)).length,100)});
test("phrasebook searches English, Chinese and pinyin",()=>{assert.ok(searchPhrases("vegetarian").some(r=>r[1].includes("素食")));assert.ok(searchPhrases("谢谢").length);assert.ok(searchPhrases("xièxie").length);assert.deepEqual(searchPhrases("no match"),[])});
test("countdown uses China date rather than UTC day and validates leap dates",()=>{
 const now=new Date("2026-12-01T17:00:00Z");assert.equal(chinaDate(now),"2026-12-02");
 assert.equal(daysUntil("2026-12-03",now),1);assert.equal(daysUntil("2026-12-02",now),0);assert.equal(daysUntil("2026-12-01",now),-1);
 assert.equal(validDate("2028-02-29"),true);assert.equal(validDate("2027-02-29"),false);assert.equal(daysUntil("bogus",now),null);
});
test("clock honors the explicit China timezone",()=>{const now=new Date("2026-12-01T17:30:00Z");assert.match(formatClock(now,"en-GB","Asia/Shanghai"),/01:30/);assert.match(formatClock(now,"en-GB","UTC"),/17:30/)});
test("conversation search is case insensitive, bounded and does not fabricate messages",()=>{const messages=[{role:"user",content:"Beijing"},{role:"assistant",content:"A".repeat(500)+"Beijing travel"}];assert.deepEqual(searchConversation(messages,""),[]);const results=searchConversation(messages,"BEIJING");assert.equal(results.length,2);assert.equal(results[1].index,1);assert.ok(results[1].snippet.length<250);assert.match(results[1].snippet,/Beijing/);assert.equal(searchConversation(Array.from({length:200},()=>messages[0]),"Beijing").length,100)});
test("unit conversion supports temperatures, distances and weights",()=>{assert.equal(convertUnit("1.609344","km_mi"),1);assert.equal(convertUnit("0","c_f"),32);assert.equal(convertUnit("32","f_c"),0);assert.equal(convertUnit("0.45359237","kg_lb"),1);assert.equal(convertUnit("-1","km_mi"),null);assert.equal(convertUnit("Infinity","c_f"),null);assert.equal(convertUnit("1","toString"),null)});
test("calendar exports China-local event as correct UTC, escapes text and folds lines",()=>{
 const data=makeCalendarEvent({title:"西湖,茶园; test "+"山".repeat(80),date:"2026-12-02",time:"09:00",duration:"90"},{now:new Date("2026-12-01T00:00:00Z"),uid:"test-123"});
 assert.match(data,/DTSTART:20261202T010000Z/);assert.match(data,/DTEND:20261202T023000Z/);assert.match(data,/SUMMARY:西湖\\,茶园\\;/);assert.ok(data.split("\r\n").every(line=>Buffer.byteLength(line)<=75));
 assert.throws(()=>makeCalendarEvent({title:"test",date:"2027-02-29",time:"09:00",duration:"90"},{uid:"test"}));
 assert.throws(()=>makeCalendarEvent({title:"test",date:"2026-12-02",time:"25:00",duration:"90"},{uid:"test"}));
});
test("all nine utilities are wired to the modal and active conversation, without network or storage",async()=>{
 const read=p=>readFile(new URL("../"+p,import.meta.url),"utf8");
 const [ui,shell,css,layout]=await Promise.all(["components/TravelToolkit.jsx","components/ChatShell.jsx","app/travel-toolkit.css","app/layout.jsx"].map(read));
 for(const id of TOOL_IDS)assert.ok(ui.includes('tool==="'+id+'"'),id);
 for(const feature of ["addExpense","addPacking","copyPhrase","daysUntil","formatClock","downloadFile","searchConversation","convertUnit","exportCalendar"])assert.ok(ui.includes(feature),feature);
 assert.match(ui,/showModal\(\)/);assert.match(ui,/aria-labelledby="toolkit-title"/);assert.match(ui,/clearInterval\(interval\)/);
 assert.match(ui,/setPacking\(old=>old\.map/);assert.match(ui,/setNotes\(e\.target\.value\)/);
 assert.match(shell,/key=\{chatIdentity\+":"\+activeTrip\.id\}/);assert.match(shell,/messages=\{messages\}/);
 assert.doesNotMatch(ui,/fetch\(|localStorage|sessionStorage|dangerouslySetInnerHTML/);
 assert.match(css,/@media\(max-width:600px\)/);assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
 assert.ok(layout.includes('import "./travel-toolkit.css";'));
});
