const minute = 60_000;
const dns = /^[a-z0-9][a-z0-9._-]{0,79}$/i;
const isId = x => typeof x === 'string' && dns.test(x);
function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value)) throw TypeError('Expected a UTC timestamp');
  const ms = Date.parse(value);
  // Date.parse can normalize invalid calendar dates, which are not evidence.
  if (!Number.isFinite(ms) || value.slice(0,19) !== new Date(ms).toISOString().slice(0,19)) throw TypeError('Invalid UTC timestamp');
  return ms;
}
function id(value, field) {
  if (!isId(value)) throw TypeError('Invalid ' + field);
  return value;
}
function refs(values) { return [...new Set(values)].sort(); }
function issue(code, prereq, recordIds, state) {
  return {code, prerequisiteId:prereq, recordIds:refs(recordIds), state};
}

/**
 * Audit explicit handoff evidence. No network, mutation, or time-of-day defaults.
 * An input record describes its own source/owner; the caller authenticates them.
 * A contradictory PASS/FAIL needs human reconciliation. Replacement is explicit.
 */
export function assessHandoff({asOf, prerequisites, evidence = [], blockers = []}) {
  const now = timestamp(asOf);
  if (!Array.isArray(prerequisites) || prerequisites.length === 0) throw TypeError('At least one prerequisite is required');
  if (!Array.isArray(evidence) || !Array.isArray(blockers)) throw TypeError('Expected evidence and blockers arrays');
  const matrix = new Map(), allIds = new Set(), byEvidenceId = new Map(), blocked = [];
  for (const p of prerequisites) {
    id(p.id,'prerequisite ID'); id(p.owner,'owner ID');
    if (matrix.has(p.id)) throw TypeError('Duplicate prerequisite ID');
    const {sources,maxAgeMinutes} = p;
    if (!Array.isArray(sources) || !sources.length || sources.some(s=>!isId(s))) throw TypeError('Expected approved source IDs');
    if (!Number.isFinite(maxAgeMinutes) || maxAgeMinutes <= 0 || !Number.isFinite(maxAgeMinutes * minute)) throw TypeError('Expected positive freshness window');
    matrix.set(p.id,{p, items:[]});
  }
  function unique(x) {
    id(x,'record ID');
    if (allIds.has(x)) throw TypeError('Duplicate record ID');
    allIds.add(x);
  }
  for (const e of evidence) {
    unique(e.id); id(e.owner,'owner ID'); id(e.source,'source ID');
    if (!matrix.has(e.prerequisiteId)) throw TypeError('Unknown prerequisite');
    if (!['PASS','FAIL'].includes(e.result)) throw TypeError('Expected PASS or FAIL');
    const item = {...e, captured:timestamp(e.observedAt)};
    byEvidenceId.set(e.id,item);
    matrix.get(e.prerequisiteId).items.push(item);
  }
  for (const b of blockers) {
    unique(b.id);
    if (b.prerequisiteId != null && !matrix.has(b.prerequisiteId)) throw TypeError('Unknown blocker prerequisite');
    if (!['OPEN','CLOSED'].includes(b.status) || !['BLOCKING','NON_BLOCKING'].includes(b.severity)) throw TypeError('Invalid blocker status or severity');
    if (b.status === 'OPEN') blocked.push(issue('OPEN_'+b.severity, b.prerequisiteId ?? null,[b.id],b.severity==='BLOCKING'?'NO_GO':'INFO'));
  }
  const findings = [...blocked], traces = [];
  for (const [k,{p,items}] of matrix) {
    const current = [], excluded = new Set(), superseded = new Set(), local = [];
    for (const e of items) {
      if (e.owner!==p.owner) { local.push(issue('OWNER_MISMATCH',k,[e.id],'INFO')); excluded.add(e.id); }
      if (!p.sources.includes(e.source)) { local.push(issue('SOURCE_NOT_APPROVED',k,[e.id],'INFO')); excluded.add(e.id); }
      if (e.captured>now) { local.push(issue('FUTURE_DATED',k,[e.id],'PENDING')); excluded.add(e.id); }
      if (e.captured<now-p.maxAgeMinutes*minute) { local.push(issue('STALE',k,[e.id],'INFO')); }
    }
    for (const e of items) {
      if (e.supersedes == null) continue;
      const previous = byEvidenceId.get(e.supersedes);
      // A newer accepted report can correct only its own source and this check.
      if (excluded.has(e.id) || e.captured<now-p.maxAgeMinutes*minute || !previous || previous.prerequisiteId!==k ||
          e.source!==previous.source || previous.owner!==e.owner || e.captured<=previous.captured) {
        local.push(issue('INVALID_SUPERSESSION',k,previous?[e.id,previous.id]:[e.id],'PENDING'));
      } else {
        superseded.add(previous.id);
        local.push(issue('SUPERSEDED',k,[e.id,previous.id],'INFO'));
      }
    }
    for(const e of items) if(!excluded.has(e.id) && !superseded.has(e.id)) current.push(e);
    const fresh = current.filter(e=>e.captured>=now-p.maxAgeMinutes*minute);
    // An approved failure remains a blocker even after it ages out. A fresh,
    // authorized correction on the same source must explicitly replace it.
    const failures = current.filter(e=>e.result==='FAIL');
    const passes = fresh.filter(e=>e.result==='PASS');
    if (failures.length && passes.length) local.push(issue('CONTRADICTORY_EVIDENCE',k,[...passes,...failures].map(e=>e.id),'NO_GO'));
    else if (failures.length) local.push(issue('FAILURE_RECORDED',k,failures.map(e=>e.id),'NO_GO'));
    else if (passes.length) local.push(issue('PREREQUISITE_VERIFIED',k,passes.map(e=>e.id),'INFO'));
    else local.push(issue('APPROVED_FRESH_EVIDENCE_MISSING',k,items.map(e=>e.id),'PENDING'));
    const relevantBlockers = blocked.filter(x=>x.prerequisiteId===k);
    traces.push({id:k,owner:p.owner,decision:decision([...local,...relevantBlockers]),recordIds:refs([...items.map(e=>e.id),...relevantBlockers.flatMap(x=>x.recordIds)])});
    findings.push(...local);
  }
  return {asOf, decision:decision(findings), prerequisites:traces.sort((a,b)=>a.id.localeCompare(b.id)),
    findings:findings.sort((a,b)=> JSON.stringify(a).localeCompare(JSON.stringify(b)))};
}
function decision(findings) {
 return findings.some(x=>x.state==='NO_GO')?'NO_GO':findings.some(x=>x.state==='PENDING')?'PENDING':'GO';
}
