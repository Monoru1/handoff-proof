import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,rank,example,lexical,asOf,buildAudit,exportReport} from '../public/review.mjs';
test('example parses without assigning ambiguous text as evidence',()=>{
 const lines=parse(example);
 assert.equal(lines.length,5);
 assert.equal(lines[0].owner,'ops-review');
 assert.equal(lines[0].observedAt,'2026-12-02T17:35:00Z');
 assert.equal(lines[4].status,'NOTE');
 assert.equal(lines[4].observedAt,null);
 assert.equal(parse('2026-02-31 17:00 | harmless @ demo | PASS: Note.')[0].observedAt,null);
 assert.throws(()=>parse(' '.repeat(8001)));
});
test('embedding ranking abstains on ambiguous and trusts only valid 384-d output',()=>{
 const [a,b,c]=[0,1,2].map(i=>Array.from({length:384},(_,j)=>Number(j===i)));
 const tie=a.map((x,i)=>(x+b[i])/Math.sqrt(2));
 const data=parse('recovery note\nheader note');
 assert.deepEqual(rank(data,[a,a,b,b,c,c,a,tie]).map(n=>n.match),['restore-check','']);
 assert.throws(()=>rank(data,[[1]]));
});
test('automatic suggestions do not clear evidence before human review',()=>{
 const lines=lexical(parse(example));
 assert.equal(lines[1].match,''); // Paraphrase intentionally bypasses the keyword list.
 assert.equal(buildAudit(lines,asOf).decision,'PENDING');
 assert.equal(buildAudit(lines,asOf).unresolved.length,5);
});
test('human-confirmed contradiction and stale note cite distinct real note IDs',()=>{
 const assign=['restore-check','service-check','service-check','rollback-readiness',''];
 const rows=parse(example).map((n,i)=>({...n,match:assign[i],confirmed:i<4}));
 const audit=buildAudit(rows,asOf);
 assert.equal(audit.decision,'NO_GO');
 assert.deepEqual(audit.findings.find(f=>f.code==='CONTRADICTORY_EVIDENCE').recordIds,['N-02','N-03']);
 assert.deepEqual(audit.findings.find(f=>f.code==='STALE').recordIds,['N-04']);
 assert.deepEqual(audit.unresolved,['N-05']);
 const md=exportReport(audit,rows,'Keyword rules');
 assert.match(md,/Decision: NO-GO/);
 assert.match(md,/N-02, N-03/);
 assert.match(md,/This is not authorization/);
});
