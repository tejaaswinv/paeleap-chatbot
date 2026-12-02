"use client";
import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {TOOL_IDS,CURRENCIES,PACKING_ITEMS,cleanLabel,moneyMinor,budgetSummary,daysUntil,chinaDate,formatClock,searchPhrases,searchConversation,CONVERSIONS,convertUnit,makeCalendarEvent} from "../lib/client/travel-toolkit.js";

const COPY={
 en:{title:"Travel toolkit",sub:"Nine little helpers for a smoother journey.",scope:"Working data stays in this open trip only. Closing this panel keeps it; changing trips, signing out or refreshing clears it. Export or copy anything you want to keep.",close:"Close",back:"All tools",names:["Budget tracker","Packing checklist","Chinese phrasebook","Trip countdown","China & local time","Travel journal","Find in conversation","Unit converter","Calendar event"],desc:["Track expenses against a budget","Tick off essentials and add your own","Search and copy useful phrases","Count down to departure","Compare two clocks","Write and download notes","Search this loaded chat","Convert distance, temperature and weight","Export your own event to a calendar"],currency:"Currency (no exchange conversion)",budget:"Total budget",expense:"Expense name",amount:"Amount",add:"Add",spent:"Spent",remaining:"Remaining",remove:"Remove",reset:"Reset expenses",progress:"Packed",item:"Add your own item",searchPhrase:"Search English, Chinese or pinyin",copy:"Copy Chinese",copied:"Copied",copyFail:"Couldn't copy. Select the Chinese text manually.",phraseNote:"Prepared phrases, not medical or allergy assurances. Confirm ingredients with staff.",date:"Departure date (China calendar)",today:"Today",days:"days to go",past:"days since departure",china:"China · UTC+8",local:"Your device time",clockNote:"Local time uses your device's configured timezone.",notes:"Your private working notes",download:"Download notes",find:"Search this conversation",empty:"No matches",searchNote:"Searches only messages already loaded in this conversation.",user:"You",assistant:"TourMate",value:"Value",unit:"Conversion",result:"Result",event:"Event title",eventDate:"Date in China",time:"Start time (China)",duration:"Duration (minutes)",ics:"Download calendar event (.ics)",calendarNote:"This creates a personal calendar entry, not a booking or verified opening time.",invalid:"Check the fields and enter valid values.",limit:"You've reached this tool's item limit.",over:"Over budget",none:"No budget set",emptyExpenses:"No expenses yet."},
 zh:{title:"旅行工具箱",sub:"九个实用工具，让旅途更轻松。",scope:"数据仅保留在当前打开的行程中。关闭工具箱不会清除；切换行程、退出登录或刷新会清除。请下载或复制需要保留的内容。",close:"关闭",back:"全部工具",names:["旅行记账","行李清单","中文短语","出发倒计时","中国与当地时间","旅行笔记","搜索对话","单位换算","日历事件"],desc:["记录支出并查看预算","勾选必备物品并添加自定义项目","搜索并复制实用短语","查看距离出发的天数","对比中国与设备当地时间","记录并下载笔记","搜索当前已加载对话","换算距离、温度和重量","导出自己的日历事件"],currency:"币种（不进行汇率换算）",budget:"总预算",expense:"支出名称",amount:"金额",add:"添加",spent:"已支出",remaining:"剩余",remove:"删除",reset:"清空支出",progress:"已打包",item:"添加自定义物品",searchPhrase:"搜索英文、中文或拼音",copy:"复制中文",copied:"已复制",copyFail:"复制失败，请手动选择中文。",phraseNote:"固定短语，不构成过敏或医疗保证，请向工作人员确认食材。",date:"出发日期（中国日期）",today:"今天出发",days:"天后出发",past:"天前出发",china:"中国 · UTC+8",local:"设备当地时间",clockNote:"当地时间采用设备时区设置。",notes:"你的临时旅行笔记",download:"下载笔记",find:"搜索当前对话",empty:"无匹配结果",searchNote:"仅搜索当前对话中已加载的消息。",user:"你",assistant:"TourMate",value:"数值",unit:"换算类型",result:"结果",event:"事件标题",eventDate:"日期（中国）",time:"开始时间（中国）",duration:"时长（分钟）",ics:"下载日历事件 (.ics)",calendarNote:"生成个人日历条目，不代表预订成功或已核实开放时间。",invalid:"请检查并输入有效信息。",limit:"已达到项目数量上限。",over:"超出预算",none:"尚未设置预算",emptyExpenses:"暂无支出。"}
};
const SYMBOLS=["¥","✓","文","日","◷","笔","⌕","⇄","▦"];
function downloadFile(name,content,type){
  const url=URL.createObjectURL(new Blob([content],{type}));
  const a=document.createElement("a");a.href=url;a.download=name;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function Field({label,children}){return <label className="toolkit-field"><span>{label}</span>{children}</label>;}
export default function TravelToolkit({language="en",messages=[]}){
  const t=COPY[language==="zh"?"zh":"en"],zh=language==="zh",locale=zh?"zh-CN":"en-US";
  const [open,setOpen]=useState(false),[tool,setTool]=useState(null),[notice,setNotice]=useState("");
  const [currency,setCurrency]=useState("CNY"),[budget,setBudget]=useState(""),[expenses,setExpenses]=useState([]);
  const [expenseName,setExpenseName]=useState(""),[expenseAmount,setExpenseAmount]=useState("");
  const [packing,setPacking]=useState(()=>PACKING_ITEMS.map(([id,en,cn])=>({id,en,cn,done:false,custom:false})));
  const [item,setItem]=useState(""),[phraseQuery,setPhraseQuery]=useState(""),[departure,setDeparture]=useState("");
  const [now,setNow]=useState(()=>new Date()),[notes,setNotes]=useState(""),[query,setQuery]=useState("");
  const [kind,setKind]=useState("km_mi"),[value,setValue]=useState("");
  const [event,setEvent]=useState({title:"",date:"",time:"09:00",duration:"60"});
  const dialog=useRef(null),trigger=useRef(null),sequence=useRef(0);
  useEffect(()=>{
    if(!open)return;
    const node=dialog.current;
    if(node&&!node.open)node.showModal();
    setNow(new Date());
    const interval=setInterval(()=>setNow(new Date()),1000*15);
    return ()=>clearInterval(interval);
  },[open]);
  function close(){
    if(dialog.current?.open)dialog.current.close();
    setOpen(false);
    requestAnimationFrame(()=>trigger.current?.focus());
  }
  function select(id){setNotice("");setTool(id);}
  function addExpense(e){
    e.preventDefault();
    const minor=moneyMinor(expenseAmount),name=cleanLabel(expenseName);
    if(!name||minor===null||minor<=0){setNotice(t.invalid);return;}
    if(expenses.length>=100){setNotice(t.limit);return;}
    const id=++sequence.current;
    setExpenses(old=>[...old,{id,name,minor}]);setExpenseName("");setExpenseAmount("");setNotice("");
  }
  function addPacking(e){
    e.preventDefault();const name=cleanLabel(item);
    if(!name){setNotice(t.invalid);return;}
    if(packing.length>=60){setNotice(t.limit);return;}
    const id="custom-"+(++sequence.current);
    setPacking(old=>[...old,{id,en:name,cn:name,done:false,custom:true}]);setItem("");setNotice("");
  }
  async function copyPhrase(phrase){
    try{await navigator.clipboard.writeText(phrase);setNotice(t.copied);}
    catch{setNotice(t.copyFail);}
  }
  const parsedBudget=budget.trim()?moneyMinor(budget):null;
  const totals=budgetSummary(parsedBudget,expenses);
  const money=minor=>new Intl.NumberFormat(locale,{style:"currency",currency,minimumFractionDigits:2,maximumFractionDigits:2}).format(minor/100);
  const days=daysUntil(departure,now),converted=convertUnit(value,kind);
  const results=searchConversation(messages,query);
  function exportCalendar(e){
    e.preventDefault();
    try{const content=makeCalendarEvent(event,{uid:crypto.randomUUID()});downloadFile("tourmate-event.ics",content,"text/calendar;charset=utf-8");setNotice("");}
    catch{setNotice(t.invalid);}
  }
  return <>
    <button ref={trigger} type="button" className="toolkit-launch" onClick={()=>{setTool(null);setNotice("");setOpen(true);}}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>{t.title}
    </button>
    {open&&typeof document!=="undefined"&&createPortal(
      <dialog className="travel-toolkit" ref={dialog} aria-labelledby="toolkit-title" onClose={close}>
        <header className="toolkit-header">
          <div><p className="toolkit-kicker">TOURMATE · 旅</p><h2 id="toolkit-title">{tool?t.names[TOOL_IDS.indexOf(tool)]:t.title}</h2><p>{tool?t.desc[TOOL_IDS.indexOf(tool)]:t.sub}</p></div>
          <button type="button" className="toolkit-close" onClick={close} aria-label={t.close}>×</button>
        </header>
        <div className="toolkit-body">
          {tool&&<button type="button" className="toolkit-back" onClick={()=>select(null)}>← {t.back}</button>}
          {!tool&&<div className="toolkit-grid">{TOOL_IDS.map((id,i)=><button type="button" key={id} onClick={()=>select(id)}><span aria-hidden="true" className="toolkit-symbol">{SYMBOLS[i]}</span><strong>{t.names[i]}</strong><small>{t.desc[i]}</small></button>)}</div>}
          {tool==="budget"&&<div className="toolkit-stack">
            <div className="toolkit-fields">
              <Field label={t.currency}><select value={currency} disabled={expenses.length>0||Boolean(budget.trim())} onChange={e=>setCurrency(e.target.value)}>{CURRENCIES.map(c=><option key={c}>{c}</option>)}</select></Field>
              <Field label={t.budget}><input value={budget} maxLength={10} inputMode="decimal" onChange={e=>setBudget(e.target.value)} placeholder="0.00" aria-invalid={Boolean(budget.trim())&&parsedBudget===null}/></Field>
            </div>
            {budget.trim()&&parsedBudget===null&&<p role="alert">{t.invalid}</p>}
            <div className="toolkit-metrics"><div><small>{t.spent}</small><strong>{money(totals.spent)}</strong></div><div><small>{totals.remaining!==null&&totals.remaining<0?t.over:t.remaining}</small><strong>{totals.remaining===null?t.none:money(totals.remaining)}</strong></div></div>
            <form className="toolkit-fields toolkit-add" onSubmit={addExpense}>
              <Field label={t.expense}><input required maxLength={100} value={expenseName} onChange={e=>setExpenseName(e.target.value)}/></Field>
              <Field label={t.amount}><input required inputMode="decimal" maxLength={10} value={expenseAmount} onChange={e=>setExpenseAmount(e.target.value)}/></Field>
              <button type="submit" className="toolkit-primary">{t.add}</button>
            </form>
            {expenses.length===0?<p>{t.emptyExpenses}</p>:<ul className="toolkit-list">{expenses.map(x=><li key={x.id}><span>{x.name}</span><strong>{money(x.minor)}</strong><button type="button" onClick={()=>setExpenses(old=>old.filter(v=>v.id!==x.id))}>{t.remove}</button></li>)}</ul>}
            {expenses.length>0&&<button type="button" className="toolkit-secondary" onClick={()=>setExpenses([])}>{t.reset}</button>}
          </div>}
          {tool==="packing"&&<div className="toolkit-stack">
            <p>{t.progress}: {packing.filter(x=>x.done).length}/{packing.length}</p>
            <progress max={packing.length} value={packing.filter(x=>x.done).length} aria-label={t.progress}/>
            <ul className="toolkit-list">{packing.map(x=><li key={x.id}><label className="toolkit-check"><input type="checkbox" checked={x.done} onChange={()=>setPacking(old=>old.map(v=>v.id===x.id?{...v,done:!v.done}:v))}/><span className={x.done?"packed":""}>{zh?x.cn:x.en}</span></label>{x.custom&&<button type="button" onClick={()=>setPacking(old=>old.filter(v=>v.id!==x.id))}>{t.remove}</button>}</li>)}</ul>
            <form className="toolkit-fields toolkit-add" onSubmit={addPacking}><Field label={t.item}><input required maxLength={100} value={item} onChange={e=>setItem(e.target.value)}/></Field><button type="submit" className="toolkit-primary">{t.add}</button></form>
          </div>}
          {tool==="phrases"&&<div className="toolkit-stack">
            <Field label={t.searchPhrase}><input value={phraseQuery} maxLength={100} onChange={e=>setPhraseQuery(e.target.value)}/></Field>
            <div className="toolkit-phrases">{searchPhrases(phraseQuery).map(([en,cn,pinyin])=><article key={en}><div><strong lang="zh">{cn}</strong><p>{pinyin}</p><small>{en}</small></div><button type="button" className="toolkit-secondary" onClick={()=>copyPhrase(cn)}>{t.copy}</button></article>)}</div>
            {searchPhrases(phraseQuery).length===0&&<p>{t.empty}</p>}<p className="toolkit-note">{t.phraseNote}</p>
          </div>}
          {tool==="countdown"&&<div className="toolkit-stack"><Field label={t.date}><input type="date" min="2000-01-01" max="2100-12-31" value={departure} onChange={e=>setDeparture(e.target.value)}/></Field>
            <div className="toolkit-feature-result">{days===null?"—":days===0?t.today:Math.abs(days)+" "+(days>0?t.days:t.past)}</div><p className="toolkit-note">{t.china}: {chinaDate(now)}</p></div>}
          {tool==="clock"&&<div className="toolkit-metrics"><div><small>{t.china}</small><strong>{formatClock(now,locale,"Asia/Shanghai")}</strong></div><div><small>{t.local}</small><strong>{formatClock(now,locale)}</strong><p className="toolkit-note">{t.clockNote}</p></div></div>}
          {tool==="journal"&&<div className="toolkit-stack"><Field label={t.notes}><textarea rows={8} maxLength={3000} value={notes} onChange={e=>setNotes(e.target.value)}/></Field><small>{notes.length}/3000</small><button type="button" className="toolkit-primary" disabled={!notes.trim()} onClick={()=>downloadFile("tourmate-notes.txt",notes,"text/plain;charset=utf-8")}>{t.download}</button></div>}
          {tool==="search"&&<div className="toolkit-stack"><Field label={t.find}><input value={query} maxLength={120} onChange={e=>setQuery(e.target.value)}/></Field><p className="toolkit-note">{t.searchNote}</p>
            {query.trim()&&results.length===0&&<p>{t.empty}</p>}<div className="toolkit-results">{results.map(r=><article key={r.index}><small>{r.role==="user"?t.user:t.assistant} · #{r.index+1}</small><p>{r.snippet}</p></article>)}</div></div>}
          {tool==="convert"&&<div className="toolkit-stack"><div className="toolkit-fields"><Field label={t.unit}><select value={kind} onChange={e=>setKind(e.target.value)}>{Object.entries(CONVERSIONS).map(([id,[from,to]])=><option key={id} value={id}>{from} → {to}</option>)}</select></Field><Field label={t.value}><input inputMode="decimal" value={value} maxLength={24} onChange={e=>setValue(e.target.value)}/></Field></div>
            <div className="toolkit-feature-result"><small>{t.result}</small>{converted===null?"—":new Intl.NumberFormat(locale,{maximumFractionDigits:4}).format(converted)+" "+CONVERSIONS[kind][1]}</div></div>}
          {tool==="calendar"&&<form className="toolkit-stack" onSubmit={exportCalendar}><Field label={t.event}><input required maxLength={120} value={event.title} onChange={e=>setEvent(old=>({...old,title:e.target.value}))}/></Field>
            <div className="toolkit-fields"><Field label={t.eventDate}><input required type="date" min="2000-01-01" max="2100-12-31" value={event.date} onChange={e=>setEvent(old=>({...old,date:e.target.value}))}/></Field><Field label={t.time}><input required type="time" value={event.time} onChange={e=>setEvent(old=>({...old,time:e.target.value}))}/></Field></div>
            <Field label={t.duration}><input required type="number" min="5" max="1440" step="1" value={event.duration} onChange={e=>setEvent(old=>({...old,duration:e.target.value}))}/></Field><p className="toolkit-note">{t.calendarNote}</p><button type="submit" className="toolkit-primary">{t.ics}</button></form>}
          {notice&&<p role="status" className="toolkit-notice">{notice}</p>}
        </div>
        <footer className="toolkit-footer">{t.scope}</footer>
      </dialog>,document.body)}
  </>;
}
