/** Pure travel toolkit calculations. No network calls or user persistence. */
export const TOOL_IDS = Object.freeze(["budget","packing","phrases","countdown","clock","journal","search","convert","calendar"]);
export const CURRENCIES = Object.freeze(["CNY","SGD","INR","USD","EUR","GBP","JPY","KRW"]);
export const PACKING_ITEMS = Object.freeze([
  ["passport","Passport and entry documents","护照及入境文件"],
  ["tickets","Transport and accommodation confirmations","交通及住宿确认单"],
  ["charger","Phone charger and adapter","手机充电器及转换插头"],
  ["medicine","Personal medication and prescriptions","个人药品及处方"],
  ["clothes","Weather-appropriate clothing","适合天气的衣物"],
  ["insurance","Travel insurance details","旅行保险资料"],
  ["payment","Payment methods and backup cash","支付方式及备用现金"],
  ["offline","Offline maps and translation resources","离线地图及翻译资料"]
]);
export const PHRASES = Object.freeze([
  ["Hello","你好","Nǐ hǎo"],
  ["Thank you","谢谢","Xièxie"],
  ["Where is the metro station?","地铁站在哪里？","Dìtiě zhàn zài nǎlǐ?"],
  ["How much does this cost?","这个多少钱？","Zhège duōshǎo qián?"],
  ["I would like a ticket, please.","我想买一张票。","Wǒ xiǎng mǎi yì zhāng piào."],
  ["Please take me to this address.","请带我去这个地址。","Qǐng dài wǒ qù zhège dìzhǐ."],
  ["Is there a vegetarian option?","有素食吗？","Yǒu sùshí ma?"],
  ["I do not eat meat, fish or eggs.","我不吃肉、鱼和鸡蛋。","Wǒ bù chī ròu, yú hé jīdàn."],
  ["Does this contain meat broth?","这里面有肉汤吗？","Zhè lǐmiàn yǒu ròutāng ma?"],
  ["Where is the restroom?","洗手间在哪里？","Xǐshǒujiān zài nǎlǐ?"],
  ["I do not understand.","我听不懂。","Wǒ tīng bù dǒng."],
  ["Please speak more slowly.","请说慢一点。","Qǐng shuō màn yìdiǎn."],
  ["Can I pay by card?","可以刷卡吗？","Kěyǐ shuākǎ ma?"],
  ["I need help.","我需要帮助。","Wǒ xūyào bāngzhù."],
  ["Where is the hotel?","酒店在哪里？","Jiǔdiàn zài nǎlǐ?"],
  ["Please write it down.","请写下来。","Qǐng xiě xiàlái."]
]);
export function cleanLabel(value, max=100){
  return typeof value==="string" ? value.replace(/[\u0000-\u001f\u007f]/gu," ").trim().slice(0,max) : "";
}
export function moneyMinor(value){
  const s=String(value??"").trim();
  if(!/^\d{1,7}(?:\.\d{1,2})?$/u.test(s))return null;
  const [whole,fraction=""]=s.split(".");
  const cents=Number(whole)*100+Number(fraction.padEnd(2,"0"));
  return Number.isSafeInteger(cents)&&cents<=100000000?cents:null;
}
export function budgetSummary(budget, expenses){
  const spent=expenses.reduce((sum,item)=>sum+item.minor,0);
  return {spent,remaining:budget===null?null:budget-spent};
}
export function validDate(value){
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/u.test(value))return false;
  const date=new Date(value+"T00:00:00Z");
  return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===value&&Number(value.slice(0,4))>=2000&&Number(value.slice(0,4))<=2100;
}
export function chinaDate(now=new Date()){
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now).map(p=>[p.type,p.value]));
  return parts.year+"-"+parts.month+"-"+parts.day;
}
export function daysUntil(date, now=new Date()){
  if(!validDate(date))return null;
  return Math.round((Date.parse(date+"T00:00:00Z")-Date.parse(chinaDate(now)+"T00:00:00Z"))/86400000);
}
export function formatClock(now, locale, zone){
  return new Intl.DateTimeFormat(locale,{hour:"2-digit",minute:"2-digit",weekday:"short",month:"short",day:"numeric",...(zone?{timeZone:zone}:{})}).format(now);
}
export function searchPhrases(query){
  const q=String(query??"").trim().toLocaleLowerCase();
  return PHRASES.filter(row=>!q||row.some(s=>s.toLocaleLowerCase().includes(q)));
}
export function searchConversation(messages,query){
  const q=String(query??"").trim().toLocaleLowerCase();
  if(!q||!Array.isArray(messages))return [];
  return messages.flatMap((m,index)=>{
    if(typeof m?.content!=="string")return [];
    const position=m.content.toLocaleLowerCase().indexOf(q);
    if(position<0)return [];
    const start=Math.max(0,position-65),end=Math.min(m.content.length,position+q.length+120);
    return [{index,role:m.role,snippet:(start?"…":"")+m.content.slice(start,end)+(end<m.content.length?"…":"")}];
  }).slice(0,100);
}
export const CONVERSIONS=Object.freeze({
  km_mi:["km","mi",x=>x/1.609344],mi_km:["mi","km",x=>x*1.609344],
  c_f:["°C","°F",x=>x*9/5+32],f_c:["°F","°C",x=>(x-32)*5/9],
  kg_lb:["kg","lb",x=>x/0.45359237],lb_kg:["lb","kg",x=>x*0.45359237]
});
export function convertUnit(value,kind){
  if(!Object.hasOwn(CONVERSIONS,kind)||typeof value!=="string"||!value.trim())return null;
  const number=Number(value);
  if(!Number.isFinite(number)||Math.abs(number)>100000000)return null;
  if(!["c_f","f_c"].includes(kind)&&number<0)return null;
  return CONVERSIONS[kind][2](number);
}
const escapeIcs=value=>String(value).replace(/\\/gu,"\\\\").replace(/\r\n|\r|\n/gu,"\\n").replace(/;/gu,"\\;").replace(/,/gu,"\\,");
const utcIcs=date=>date.toISOString().replace(/[-:]/gu,"").replace(/\.\d{3}Z$/u,"Z");
function foldIcs(line){
  const encoder=new TextEncoder();
  let current="",size=0;const rows=[];
  for(const char of line){
    const n=encoder.encode(char).length;
    if(size+n>75){rows.push(current);current=" ";size=1;}
    current+=char;size+=n;
  }
  rows.push(current);return rows.join("\r\n");
}
export function makeCalendarEvent({title,date,time,duration}, {now=new Date(),uid}={}){
  const name=cleanLabel(title,120);
  if(!name||!validDate(date)||typeof time!=="string"||!/^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(time))throw new Error("invalid event");
  const minutes=Number(duration);
  if(!Number.isInteger(minutes)||minutes<5||minutes>1440)throw new Error("invalid duration");
  if(typeof uid!=="string"||!/^[a-z0-9-]{1,80}$/iu.test(uid))throw new Error("invalid id");
  // China civil time is UTC+08:00 for the supported date range (2000–2100).
  const start=new Date(date+"T"+time+":00+08:00");
  const end=new Date(start.valueOf()+minutes*60000);
  return ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//TourMate//Travel Toolkit//EN","CALSCALE:GREGORIAN","BEGIN:VEVENT","UID:"+uid+"@tourmate","DTSTAMP:"+utcIcs(now),"DTSTART:"+utcIcs(start),"DTEND:"+utcIcs(end),"SUMMARY:"+escapeIcs(name),"END:VEVENT","END:VCALENDAR"].map(foldIcs).join("\r\n")+"\r\n";
}
