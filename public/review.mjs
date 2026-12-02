import {assessHandoff} from './audit.mjs';

export const asOf='2026-12-02T18:00:00Z';
export const policy=[
 {id:'restore-check',title:'Recovery test',owner:'ops-review',sources:['restore-log'],maxAgeMinutes:90,color:'blue',phrases:[
   'Data recovered from a backup could be opened and verified in a recovery drill.',
   'Restoring the archived data succeeded; backup recovery and integrity verification.',
 ]},
 {id:'service-check',title:'Service health',owner:'service-review',sources:['smoke-primary','smoke-secondary'],maxAgeMinutes:30,color:'purple',phrases:[
   'A health check or smoke test measured HTTP responses and service availability.',
   'The canary endpoint responds normally, or customer-facing requests return server errors.',
 ]},
 {id:'rollback-readiness',title:'Reversal readiness',owner:'release-review',sources:['release-checklist'],maxAgeMinutes:60,color:'green',phrases:[
   'A rollback checklist confirms the prior release can be redeployed if this change is reversed.',
   'A fallback release is ready and the team can roll back to the known good version.',
 ]},
];
export const example=String.raw`2026-12-02 17:35 | ops-review @ restore-log | PASS: The rehearsal opened the recovered archive and verified its contents.
2026-12-02 17:40 | service-review @ smoke-primary | FAIL: Requests came back with 503 from the customer-facing route.
2026-12-02 17:48 | service-review @ smoke-secondary | PASS: Customer requests got a normal HTTP 200 response.
2026-12-02 15:00 | release-review @ release-checklist | PASS: The previous release is ready to redeploy if the change is reversed.
We should investigate the inconsistent results before the next shift takes over.`;
const status=/^(PASS|FAIL|PENDING|BLOCKING|NOTE)\s*[:–-]\s*/i;
const metadata=/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d)(?::(\d\d))?(?:Z)?\s*\|\s*([\w.-]{1,80})\s*@\s*([\w.-]{1,80})\s*\|\s*(.+)$/;
export function parse(input) {
 if(typeof input!=='string'||input.length>8000)throw Error('Use up to 8,000 characters.');
 const lines=input.split(/\r?\n/).map((text,index)=>({text:text.trim(),index})).filter(x=>x.text);
 if(!lines.length||lines.length>24||lines.some(x=>x.text.length>420))throw Error('Add 1–24 notes, with no more than 420 characters per line.');
 return lines.map(({text,index})=>{
  const m=text.match(metadata), body=m?.[6]??text, prefix=body.match(status);
  const ts=m&&m[1]+'T'+m[2]+':'+(m[3]??'00')+'Z';
  const dateValid=ts&&Number.isFinite(Date.parse(ts))&&new Date(ts).toISOString().slice(0,19)===ts.slice(0,19);
  return {id:'N-'+String(index+1).padStart(2,'0'),text,body: body.replace(status,'').trim(),
   observedAt:dateValid?ts:null,owner:m?.[4]??null,source:m?.[5]??null,status:prefix?.[1].toUpperCase()??'NOTE'};
 });
}
const terms=[
 /\b(backups?|archiv\w*|recover\w*|restor\w*|rehearsal)\b/gi,
 /\b(health|http|endpoint|canary|availability|smoke|status|service)\b/gi,
 /\b(rollback|revers\w*|redeploy\w*|fallback|prior release|previous release)\b/gi,
];
export function lexical(notes) {
 return notes.map(n=>{
  const s=terms.map((r,i)=>({i,num:(n.body.match(r)??[]).length})).sort((a,b)=>b.num-a.num);
  return s[0].num&&s[0].num>s[1].num?{...n,match:policy[s[0].i].id,score:null}:{...n,match:'',score:null};
 });
}
export function rank(notes, vectors) {
 const anchors=policy.flatMap(p=>p.phrases);
 if(vectors.length!==anchors.length+notes.length||vectors.some(v=>!Array.isArray(v)||v.length!==384||v.some(x=>!Number.isFinite(x))))throw Error('Unexpected model output.');
 return notes.map((n,j)=>{
  const sims=policy.map((p,i)=>({id:p.id,score:Math.max(...p.phrases.map((_,k)=>dot(vectors[i*2+k],vectors[anchors.length+j])))})).sort((a,b)=>b.score-a.score);
  const {id,score}=sims[0];
  return {...n,match:score>=0.36&&score-sims[1].score>=0.035?id:'',score};
 });
}
function dot(a,b){return a.reduce((total,x,i)=>total+x*b[i],0);}
export function buildAudit(rows, timestamp) {
 const evidence=[],blockers=[],unresolved=[];
 for(const n of rows) {
   const approved=policy.find(p=>p.id===n.match&&p.owner===n.owner&&p.sources.includes(n.source));
   if(n.status==='BLOCKING'&&n.confirmed&&approved&&n.observedAt&&n.observedAt<=timestamp) {
    blockers.push({id:n.id,prerequisiteId:n.match||null,status:'OPEN',severity:'BLOCKING'}); continue;
   }
   if(!n.match||!n.confirmed||!n.owner||!n.source||!n.observedAt||!['PASS','FAIL'].includes(n.status)) {unresolved.push(n);continue;}
   evidence.push({...n,prerequisiteId:n.match,result:n.status});
 }
 const review=assessHandoff({asOf:timestamp,prerequisites:policy,evidence,blockers});
 return {...review, unresolved:unresolved.map(n=>n.id), decision:review.decision==='GO'&&unresolved.length?'PENDING':review.decision};
}
const md=s=>String(s??'').replace(/[<>()\[\]#*`\\]/g,m=>'\\'+m);
export function exportReport(report,rows,mode) {
 const findings=report.findings.map(f=>'- '+f.code.toLowerCase().replaceAll('_',' ')+' ('+(f.recordIds.join(', ')||'no cited evidence')+')');
 return ['# Handoff Proof','', 'Decision: '+report.decision.replace('_','-'),
  'Reviewed as of '+report.asOf, 'Matching: '+mode, '', '## Checks',
  ...report.prerequisites.map(p=>'- '+p.id+': '+p.decision+' ('+(p.recordIds.join(', ')||'no cited evidence')+')'),
  '', '## Findings', ...findings, '', 'Unresolved notes: '+(report.unresolved.join(', ')||'None'),
  '', '## Source notes', ...rows.map(n=>'- **'+n.id+'** '+md(n.text)),
  '', 'Human-reviewed draft. This is not authorization to release or change infrastructure.'].join('\n');
}
