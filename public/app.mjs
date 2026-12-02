import {asOf,policy,example,parse,lexical,rank,buildAudit,exportReport} from './review.mjs';
const $=id=>document.getElementById(id);
const notes=$('notes'),asof=$('asof'),semantic=$('semantic'),rules=$('rules'),processing=$('processing'),mode=$('mode'),verdict=$('verdict'),checks=$('checks'),approval=$('approve'),exportBtn=$('export');
const make=(tag,cls,txt)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(txt!=null)el.textContent=txt;return el;};
const checkname=id=>policy.find(p=>p.id===id)?.title??'Handoff-wide';
const alabel=state=>state.replace('_','-');
let rows=[],report,runMode='',epoch=0,worker,pending;
const initial=checks.firstElementChild.cloneNode(true);
for(const p of policy){$('policy').append(make('dt','',p.title),make('dd','',p.owner+' · '+p.sources.join(' or ')+' · '+p.maxAgeMinutes+' minutes'));}
function invalidate(message=''){
 epoch++;
 if(pending){pending.cancel();pending=undefined;}
 rows=[];report=null;runMode='';approval.checked=false;exportBtn.disabled=true;
 $('review-panel').hidden=true;$('review-actions').hidden=true;$('findings').replaceChildren();checks.replaceChildren(initial.cloneNode(true));
 verdict.textContent='AWAITING NOTES';verdict.className='badge';mode.textContent='Semantic matching suggests a check. Only explicitly verified source notes can support a verdict.';
 processing.textContent=message;semantic.disabled=rules.disabled=false;
}
function loadExample(){notes.value=example;asof.value=asOf.slice(0,16);invalidate();}
notes.addEventListener('input',()=>invalidate('Input changed. Run a fresh review.'));
asof.addEventListener('input',()=>invalidate('Review time changed. Run a fresh review.'));
$('sample').onclick=loadExample;
loadExample();
function vectors(text,id){
 if(!worker)worker=new Worker(new URL('./sem-worker.mjs',import.meta.url),{type:'module'});
 const w=worker;
 return new Promise((resolve,reject)=>{
  const fallback=()=>{clearTimeout(timer);w.terminate();worker=undefined;reject(Error('Model unavailable'));};
  const timer=setTimeout(fallback,105000);
  pending={cancel:fallback};
  w.onmessage=({data})=>{
    if(data.id!==id)return;
    if(data.progress!=null){if(id===epoch)processing.textContent='Downloading local model · '+data.progress+'%';return;}
    clearTimeout(timer);pending=undefined;
    data.vectors?resolve(data.vectors):fallback();
  };
  w.onerror=fallback;
  w.postMessage({id,text});
 });
}
function time(){const val=asof.value;if(!val)throw Error('Set a review time in UTC.');return val+(val.length===16?':00':'')+'Z';}
semantic.onclick=()=>run(true);
rules.onclick=()=>run(false);
async function run(useAI){
 let data;
 try{data=parse(notes.value);time();}
 catch(e){processing.textContent=e.message;return;}
 const id=++epoch;
 semantic.disabled=rules.disabled=true;
 processing.textContent=useAI?'Loading English embedding model. This may take a minute.':'Applying explicit keyword rules.';
 try{
  if(useAI){
   try{
    const emb=await vectors([...policy.flatMap(p=>p.phrases),...data.map(n=>n.body||n.text)],id);
    if(id!==epoch)return;
    rows=rank(data,emb);runMode='Semantic · MiniLM on this device';
   }catch{
    if(id!==epoch)return;
    rows=lexical(data);runMode='Keyword fallback · model unavailable';
   }
  }else{rows=lexical(data);runMode='Keyword rules · no semantic model used';}
  if(id!==epoch)return;
  rows=rows.map(n=>({...n,confirmed:false}));
  approval.checked=false;exportBtn.disabled=true;
  $('review-panel').hidden=false;
  mode.textContent=runMode;
  $('review-actions').hidden=false;
  processing.textContent=runMode+'. Verify each suggested assignment before it counts.';
  renderRows();renderReport();
 }finally{if(id===epoch)semantic.disabled=rules.disabled=false;}
}
function badge(state){return make('span','badge '+state,alabel(state));}
function linkList(ids){
 const items=make('div','source-list');
 for(const id of ids){const a=make('a','',id);a.href='#'+id;items.append(a);}
 if(!ids.length)items.append(make('span','','No linked evidence'));
 return items;
}
const names={
 OPEN_BLOCKING:'Confirmed blocking note is still open',
 OPEN_NON_BLOCKING:'Open non-blocking note',
 OWNER_MISMATCH:'Owner does not match the evidence policy',
 SOURCE_NOT_APPROVED:'Source is not approved for this check',
 FUTURE_DATED:'Timestamp falls after review time',
 STALE:'Evidence is outside the freshness window',
 INVALID_SUPERSESSION:'Correction could not be verified',
 SUPERSEDED:'Earlier note was explicitly replaced',
 CONTRADICTORY_EVIDENCE:'Conflicting PASS and FAIL reports',
 FAILURE_RECORDED:'Approved evidence reports a failure',
 PREREQUISITE_VERIFIED:'Prerequisite verified',
 APPROVED_FRESH_EVIDENCE_MISSING:'Approved fresh evidence still needed'
};
function renderReport(){
 try{report=buildAudit(rows,time());}catch(e){processing.textContent=e.message;return;}
 verdict.textContent=alabel(report.decision);verdict.className='badge '+report.decision;
 checks.replaceChildren(...report.prerequisites.map(p=>{
   const item=make('div','check'),head=make('div','check-line');
   head.append(make('strong','',checkname(p.id)),badge(p.decision));item.append(head,linkList(p.recordIds));return item;
 }));
 const findings=report.findings.filter(f=>f.code!=='PREREQUISITE_VERIFIED').map(f=>{
   const note=make('div','find '+f.state);note.append(make('strong','',(names[f.code]??f.code)+' · '+checkname(f.prerequisiteId)),linkList(f.recordIds));return note;
 });
 $('findings').replaceChildren(...findings);
 $('unresolved').textContent=report.unresolved.length ? report.unresolved.length+' unresolved note'+(report.unresolved.length===1?'':'s') : 'All notes reviewed';
}
function renderRows(){
 const list=$('rows');
 list.replaceChildren(...rows.map(n=>{
   const rec=make('article','record');rec.id=n.id;
   const top=make('div','rec-top'), raw=make('p','',n.text);
   top.append(make('strong','',n.id),make('span','badge',n.status));rec.append(top,raw);
   const div=make('div','controls'), label=make('label','','Assign to '),sel=make('select');
   sel.setAttribute('aria-label','Assign '+n.id);
   sel.append(new Option('Unmatched / context',''),...policy.map(p=>new Option(p.title,p.id)));sel.value=n.match;
   label.append(sel);div.append(label);
   const use=make('label'), box=make('input');box.type='checkbox';box.setAttribute('aria-label','Use '+n.id+' as evidence');use.append(box,document.createTextNode(' Use as evidence'));
   const state=make('span','hint',n.score==null?'':n.match?'Semantic score: '+n.score.toFixed(2):'Low or ambiguous similarity');
   const enabled=()=>!!(n.match&&n.observedAt&&n.source&&n.owner&&['PASS','FAIL','BLOCKING'].includes(n.status));
   box.disabled=!enabled();
   sel.onchange=()=>{n.match=sel.value;n.confirmed=false;box.checked=false;box.disabled=!enabled();state.textContent='Manually assigned';changed();};
   box.onchange=()=>{n.confirmed=box.checked;changed();};
   div.append(use,state);rec.append(div);return rec;
 }));
}
function changed(){approval.checked=false;exportBtn.disabled=true;renderReport();}
approval.onchange=()=>{exportBtn.disabled=!approval.checked||!report;};
exportBtn.onclick=()=>{
 if(!approval.checked||!report)return;
 const url=URL.createObjectURL(new Blob([exportReport(report,rows,runMode)],{type:'text/markdown;charset=utf-8'}));
 const a=make('a');a.href=url;a.download='handoff-proof-report.md';document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),2000);
};
