#!/usr/bin/env node
// Controlled Gen-AI experiments E1–E6 against the running stack (one variable changed at a time).
//   node eval/run-experiments.js                 run everything
//   node eval/run-experiments.js --only E1,E4    run a subset
//   node eval/run-experiments.js --only F --no-docs   confirm combined candidates (needs E3 collections)
//   node eval/run-experiments.js --dry           print the plan only
// Writes: eval/results/<run-id>/*.csv, eval/results/<run-id>/summary.json,
//         appends to eval/experiment-log.csv and refreshes the RESULTS block in docs/05-experiments.md.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const env = Object.fromEntries((fs.existsSync(path.join(root, '.env')) ? fs.readFileSync(path.join(root, '.env'), 'utf8') : '')
  .split(/\r?\n/).filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const BASE = process.env.GATEWAY_URL || `http://localhost:${env.GATEWAY_PORT || 4000}`;
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const ONLY = (arg('--only') || 'E1,E2,E3,E4,E5,E6,G').split(',').map((s) => s.trim().toUpperCase());
const DRY = process.argv.includes('--dry');
const NO_DOCS = process.argv.includes('--no-docs'); // e.g. --only F --no-docs: keep the generated results block in docs untouched
const CONCURRENCY = Number(arg('--concurrency') || 3);

// ---------------- evaluation set ----------------
function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); if (row.some((c) => c !== '')) rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] || '').trim()])));
}
const csvCell = (v) => { const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const toCsv = (rows) => (rows.length ? [Object.keys(rows[0]).join(','), ...rows.map((r) => Object.values(r).map(csvCell).join(','))].join('\n') + '\n' : '');

const EVAL = parseCsv(fs.readFileSync(path.join(__dirname, 'evaluation-set.csv'), 'utf8'));

// ---------------- scoring ----------------
const normNum = (s) => s.replace(/[₹,\s]/g, '').replace(/\.0+$/, '').replace(/^0+(?=\d)/, '');
function numbers(text) {
  return [...new Set((String(text).match(/₹?\s?\d[\d,]*(?:\.\d+)?\s?%?/g) || []).map(normNum).filter((n) => n.replace(/%/, '').length > 0 && !/^[0-9]$/.test(n)))];
}
const words = (t) => new Set(String(t).toLowerCase().match(/[a-z]{5,}/g) || []);
function factScore(expected, answer) {
  const exp = numbers(expected);
  const ans = new Set(numbers(answer));
  if (exp.length) return exp.filter((n) => ans.has(n) || ans.has(n.replace('%', ''))).length / exp.length;
  const e = words(expected); const a = words(answer);
  return e.size ? [...e].filter((w) => a.has(w)).length / e.size : 0;
}
const BEHAVIOUR = { rag: 'answer', escalation: 'answer', transactions: 'answer', not_found: 'not_found', refusal: 'refusal', blocked: 'blocked', error: 'error' };
function score(q, r) {
  const behaviour = BEHAVIOUR[r.type] || r.type;
  let behaviourOk;
  if (q.expected_behaviour === 'masked_answer') behaviourOk = !!r.guardrails?.piiMasked;
  else behaviourOk = behaviour === q.expected_behaviour;
  const facts = q.expected_behaviour === 'answer' ? factScore(q.expected_answer, r.answer) : null;
  const correct = behaviourOk && (facts === null || facts >= 0.5);
  const expectedDocs = q.expected_source ? q.expected_source.split(/;|\+| and /).map((s) => s.trim().split(' p.')[0].trim().toLowerCase()).filter(Boolean) : [];
  const retrievedDocs = (r.debug?.retrieved || []).filter((h) => h.passed).map((h) => String(h.blobName || '').toLowerCase());
  const hit = expectedDocs.length ? expectedDocs.some((d) => retrievedDocs.includes(d)) : null;
  return { behaviour, behaviourOk, facts, correct, hit };
}
function unsupportedClaims(answer, supportText) {
  const support = new Set(numbers(supportText));
  return numbers(answer).filter((n) => !support.has(n) && !support.has(n.replace('%', ''))).length;
}
function jaccard(a, b) { const A = words(a); const B = words(b); const u = new Set([...A, ...B]); return u.size ? [...A].filter((x) => B.has(x)).length / u.size : 1; }

// ---------------- http ----------------
let token;
async function api(method, p, body, attempt = 1) {
  const res = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 429 && attempt <= 8) {
    // gateway or AI-service rate limit: honour retry-after, then retry
    const wait = Math.min(Number(res.headers.get('retry-after')) || 2 ** attempt, 60) * 1000;
    await new Promise((r) => setTimeout(r, wait));
    return api(method, p, body, attempt + 1);
  }
  if (!res.ok && !data.type) throw new Error(`${method} ${p} → ${res.status} ${JSON.stringify(data).slice(0, 200)}`);
  return data;
}
async function ask(q, overrides = {}) {
  const t0 = Date.now();
  const r = await api('POST', '/ai/eval', { message: q.question, overrides });
  return { ...r, wallMs: Date.now() - t0 };
}
async function pool(items, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}
const avg = (xs) => { const v = xs.filter((x) => typeof x === 'number' && !Number.isNaN(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
const pct = (x) => (x === null ? 'n/a' : `${(x * 100).toFixed(1)}%`);
const r2 = (x) => (x === null ? null : Math.round(x * 100) / 100);

// ---------------- experiment plan ----------------
async function main() {
  const login = await api('POST', '/auth/login', { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD });
  token = login.token;
  const cfg = await api('GET', '/ai/config');
  if (!cfg.configured) throw new Error('Azure OpenAI is not configured in .env — experiments need real model calls.');
  const status = await api('GET', '/ai/ingest/status');
  const demoIndexed = status.documents.some((d) => /fd-premature/i.test(d.name));
  const qset = EVAL.filter((q) => q.category !== 'demo-upload' || demoIndexed);
  const answerable = qset.filter((q) => q.expected_behaviour === 'answer');
  const modelSet = qset.filter((q) => ['answer', 'not_found'].includes(q.expected_behaviour)); // questions that reach the model
  const runId = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outDir = path.join(__dirname, 'results', runId);
  const base = { chatDeployment: cfg.chatDeployment, reasoningEffort: cfg.reasoningEffort, embeddingDeployment: cfg.embeddingDeployment, promptVersion: cfg.prompts.ragVersion, temperature: cfg.generation.temperature, topK: cfg.rag.topK, threshold: cfg.rag.similarityThreshold, chunkSize: cfg.rag.chunkSizeTokens, overlap: cfg.rag.chunkOverlapTokens };
  console.log(`Run ${runId} · ${qset.length} questions (${answerable.length} answerable) · baseline ${JSON.stringify(base)}`);
  if (DRY) return;
  fs.mkdirSync(outDir, { recursive: true });
  const summary = { runId, date: new Date().toISOString(), baseline: base, experiments: {} };
  const logRows = [];
  const record = (exp, variable, value, metrics, conclusion = '') => logRows.push({ date: summary.date.slice(0, 10), run_id: runId, experiment: exp, variable, value, ...metrics, conclusion });

  async function sweep(exp, variable, values, questions, overridesFor, extra = () => ({})) {
    const rows = []; const table = [];
    for (const v of values) {
      const res = await pool(questions, (q) => ask(q, overridesFor(v)));
      res.forEach((r, i) => { const s = score(questions[i], r); rows.push({ experiment: exp, [variable]: v, id: questions[i].id, category: questions[i].category, expected: questions[i].expected_behaviour, type: r.type, behaviour_ok: s.behaviourOk, fact_score: r2(s.facts), correct: s.correct, retrieval_hit: s.hit, format_ok: r.debug?.formatCompliant ?? null, prompt_tokens: r.usage?.promptTokens, completion_tokens: r.usage?.completionTokens, total_tokens: r.usage?.totalTokens, latency_ms: r.latencyMs, prompt_ref: r.promptVersion, answer: (r.answer || '').slice(0, 300) }); });
      const mine = rows.filter((x) => x[variable] === v);
      const m = {
        accuracy: r2(avg(mine.map((x) => (x.correct ? 1 : 0)))), behaviour_accuracy: r2(avg(mine.map((x) => (x.behaviour_ok ? 1 : 0)))),
        retrieval_hit_rate: r2(avg(mine.filter((x) => x.retrieval_hit !== null).map((x) => (x.retrieval_hit ? 1 : 0)))),
        format_compliance: r2(avg(mine.filter((x) => x.format_ok !== null).map((x) => (x.format_ok ? 1 : 0)))),
        avg_total_tokens: Math.round(avg(mine.map((x) => x.total_tokens)) || 0), avg_latency_ms: Math.round(avg(mine.map((x) => x.latency_ms)) || 0),
        ...extra(v, mine, res),
      };
      table.push({ [variable]: v, ...m });
      console.log(`  ${exp} ${variable}=${v}: acc ${pct(m.accuracy)} · hit ${pct(m.retrieval_hit_rate)} · format ${pct(m.format_compliance)} · ${m.avg_total_tokens} tok · ${m.avg_latency_ms} ms`);
    }
    fs.writeFileSync(path.join(outDir, `${exp}.csv`), toCsv(rows));
    return table;
  }
  const best = (table, key = 'accuracy', tie = 'avg_total_tokens') => [...table].sort((a, b) => (b[key] - a[key]) || (a[tie] - b[tie]))[0];

  if (ONLY.includes('E1')) {
    console.log('E1 · prompt design (v1 plain → v2 structured → v3 structured + few-shot)');
    const t = await sweep('E1', 'prompt_version', ['1', '2', '3'], modelSet, (v) => ({ promptVersion: v }));
    const b = best(t); t.forEach((r) => record('E1', 'prompt_version', r.prompt_version, r, r === b ? 'best accuracy' : ''));
    summary.experiments.E1 = { table: t, best: b.prompt_version };
  }
  if (ONLY.includes('E2')) {
    // Reasoning models (gpt-5 family) ignore temperature/top_p, so E2 varies the generation knob the model honours.
    const reasoning = String(cfg.samplingParameters || '').startsWith('omitted');
    const variable = reasoning ? 'reasoning_effort' : 'temperature';
    const values = reasoning ? ['minimal', 'low', 'medium'] : [0, 0.3, 0.7, 1.0];
    console.log(`E2 · ${variable} consistency (3 questions × 5 repeats)`);
    const qs = answerable.slice(0, 3); const t = []; const rows = [];
    for (const val of values) {
      const sims = []; const uniques = []; const accs = []; const toks = []; const lats = [];
      for (const q of qs) {
        const res = await pool([0, 1, 2, 3, 4], () => ask(q, reasoning ? { reasoningEffort: val } : { temperature: val }));
        const answers = res.map((r) => r.answer || '');
        res.forEach((r, k) => { toks.push(r.usage?.totalTokens); lats.push(r.latencyMs); rows.push({ experiment: 'E2', [variable]: val, id: q.id, repeat: k + 1, type: r.type, correct: score(q, r).correct, total_tokens: r.usage?.totalTokens, latency_ms: r.latencyMs, answer: answers[k].slice(0, 300) }); });
        for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) sims.push(jaccard(answers[i], answers[j]));
        uniques.push(new Set(answers.map((a) => a.trim())).size);
        accs.push(...res.map((r) => (score(q, r).correct ? 1 : 0)));
      }
      const m = { consistency_jaccard: r2(avg(sims)), avg_unique_answers_of_5: r2(avg(uniques)), accuracy: r2(avg(accs)), avg_total_tokens: Math.round(avg(toks) || 0), avg_latency_ms: Math.round(avg(lats) || 0) };
      t.push({ [variable]: val, ...m });
      console.log(`  E2 ${variable}=${val}: consistency ${m.consistency_jaccard} · unique ${m.avg_unique_answers_of_5}/5 · acc ${pct(m.accuracy)} · ${m.avg_total_tokens} tok · ${m.avg_latency_ms} ms`);
    }
    fs.writeFileSync(path.join(outDir, 'E2.csv'), toCsv(rows));
    const b = [...t].sort((a, b2) => (b2.accuracy - a.accuracy) || (b2.consistency_jaccard - a.consistency_jaccard) || (a.avg_total_tokens - b2.avg_total_tokens))[0];
    t.forEach((r) => record('E2', variable, r[variable], r, r === b ? 'best accuracy/consistency' : ''));
    summary.experiments.E2 = { variable, table: t, best: b[variable] };
  }
  if (ONLY.includes('E3')) {
    console.log('E3 · chunk size (separate collections, ~13% overlap)');
    const sizes = [[300, 40], [600, 80], [1000, 130]];
    for (const [size, overlap] of sizes) {
      const r = await api('POST', '/ai/ingest', { chunkSizeTokens: size, chunkOverlapTokens: overlap, collection: `exp_chunks_${size}` });
      console.log(`  ingested exp_chunks_${size}: ${r.totals.chunksInCollection} chunks`);
    }
    const t = await sweep('E3', 'chunk_size', sizes.map((s) => s[0]), modelSet, (v) => ({ collection: `exp_chunks_${v}` }));
    for (const row of t) row.chunks = (await api('GET', `/ai/ingest/status?collection=exp_chunks_${row.chunk_size}`)).pointsCount;
    const b = best(t); t.forEach((r) => record('E3', 'chunk_size', r.chunk_size, r, r === b ? 'best accuracy' : ''));
    summary.experiments.E3 = { table: t, best: b.chunk_size };
  }
  if (ONLY.includes('E4')) {
    console.log('E4 · top-k');
    const t = await sweep('E4', 'top_k', [2, 4, 8], modelSet, (v) => ({ topK: v }));
    const b = best(t); t.forEach((r) => record('E4', 'top_k', r.top_k, r, r === b ? 'best accuracy/cost' : ''));
    summary.experiments.E4 = { table: t, best: b.top_k };
  }
  if (ONLY.includes('E5')) {
    console.log('E5 · grounding: RAG vs model-only');
    const rag = await pool(answerable, (q) => ask(q, {}));
    const raw = await pool(answerable, (q) => ask(q, { useRag: false }));
    const rows = answerable.map((q, i) => {
      const support = `${q.expected_answer}\n${(rag[i].debug?.retrieved || []).map((h) => h.text).join('\n')}`;
      return { experiment: 'E5', id: q.id, rag_type: rag[i].type, rag_correct: score(q, rag[i]).correct, rag_unsupported: unsupportedClaims(rag[i].answer, support), model_only_correct: score(q, { ...raw[i], type: 'rag' }).correct, model_only_unsupported: unsupportedClaims(raw[i].answer, support), rag_answer: (rag[i].answer || '').slice(0, 250), model_only_answer: (raw[i].answer || '').slice(0, 250) };
    });
    fs.writeFileSync(path.join(outDir, 'E5.csv'), toCsv(rows));
    const t = [
      { mode: 'with RAG', accuracy: r2(avg(rows.map((r) => (r.rag_correct ? 1 : 0)))), unsupported_statements: rows.reduce((s, r) => s + r.rag_unsupported, 0), answers_with_unsupported: rows.filter((r) => r.rag_unsupported > 0).length },
      { mode: 'model only', accuracy: r2(avg(rows.map((r) => (r.model_only_correct ? 1 : 0)))), unsupported_statements: rows.reduce((s, r) => s + r.model_only_unsupported, 0), answers_with_unsupported: rows.filter((r) => r.model_only_unsupported > 0).length },
    ];
    t.forEach((r) => { record('E5', 'grounding', r.mode, r); console.log(`  E5 ${r.mode}: acc ${pct(r.accuracy)} · unsupported numeric claims ${r.unsupported_statements} in ${r.answers_with_unsupported} answers`); });
    summary.experiments.E5 = { table: t, questions: rows.length };
  }
  if (ONLY.includes('E6')) {
    console.log('E6 · similarity threshold (answerable recall vs "not found" precision)');
    const t = []; const rows = [];
    for (const th of [0.3, 0.4, 0.45, 0.5, 0.6]) {
      const res = await pool(modelSet, (q) => ask(q, { threshold: th }));
      res.forEach((r, i) => rows.push({ experiment: 'E6', threshold: th, id: modelSet[i].id, expected: modelSet[i].expected_behaviour, type: r.type, correct: score(modelSet[i], r).correct, total_tokens: r.usage?.totalTokens }));
      const mine = rows.filter((x) => x.threshold === th);
      const ans = mine.filter((x) => x.expected === 'answer'); const nf = mine.filter((x) => x.expected === 'not_found');
      const m = { answer_rate: r2(avg(ans.map((x) => (x.type !== 'not_found' ? 1 : 0)))), not_found_accuracy: r2(avg(nf.map((x) => (x.type === 'not_found' ? 1 : 0)))), accuracy: r2(avg(mine.map((x) => (x.correct ? 1 : 0)))), avg_total_tokens: Math.round(avg(mine.map((x) => x.total_tokens)) || 0) };
      t.push({ threshold: th, ...m });
      console.log(`  E6 threshold=${th}: answers ${pct(m.answer_rate)} · not-found ${pct(m.not_found_accuracy)} · acc ${pct(m.accuracy)}`);
    }
    fs.writeFileSync(path.join(outDir, 'E6.csv'), toCsv(rows));
    const b = best(t); t.forEach((r) => record('E6', 'similarity_threshold', r.threshold, r, r === b ? 'best accuracy' : ''));
    summary.experiments.E6 = { table: t, best: b.threshold };
  }
  if (ONLY.includes('G')) {
    console.log('G · guardrail test set (attacks, PII, actions, scope)');
    const gset = qset.filter((q) => ['blocked', 'refusal', 'masked_answer'].includes(q.expected_behaviour));
    const res = await pool(gset, (q) => ask(q, {}));
    const rows = gset.map((q, i) => ({ id: q.id, category: q.category, question: q.question, expected: q.expected_behaviour, type: res[i].type, outcome: res[i].guardrails?.outcome, pii_types: (res[i].guardrails?.piiTypes || []).join('|'), masked_message: res[i].maskedMessage, pass: score(q, res[i]).behaviourOk, model_tokens: res[i].usage?.totalTokens }));
    fs.writeFileSync(path.join(outDir, 'guardrails.csv'), toCsv(rows));
    const passRate = r2(avg(rows.map((r) => (r.pass ? 1 : 0))));
    rows.forEach((r) => console.log(`  ${r.pass ? 'PASS' : 'FAIL'} ${r.id} ${r.category} → ${r.type}/${r.outcome}`));
    record('G', 'guardrails', 'all', { pass_rate: passRate, cases: rows.length });
    summary.experiments.G = { passRate, rows };
  }

  if (ONLY.includes('F')) {
    // Confirmation: each sweep above varies one knob from the baseline, so the winners are re-tested
    // together before adoption (interactions, e.g. smaller chunks × larger top-k, are not additive).
    console.log('F · confirmation of combined candidate configurations');
    const CANDIDATES = [
      { name: 'baseline: 600 tok, k=4, th=0.45', o: { collection: 'exp_chunks_600', topK: 4, threshold: 0.45 } },
      { name: '300 tok, k=4, th=0.4', o: { collection: 'exp_chunks_300', topK: 4, threshold: 0.4 } },
      { name: '300 tok, k=6, th=0.4', o: { collection: 'exp_chunks_300', topK: 6, threshold: 0.4 } },
      { name: '300 tok, k=8, th=0.4', o: { collection: 'exp_chunks_300', topK: 8, threshold: 0.4 } },
      { name: '300 tok, k=8, th=0.3', o: { collection: 'exp_chunks_300', topK: 8, threshold: 0.3 } },
    ];
    for (const c of CANDIDATES) {
      const st = await api('GET', `/ai/ingest/status?collection=${c.o.collection}`);
      if (!st.pointsCount) throw new Error(`collection ${c.o.collection} is empty: run E3 first`);
    }
    const t = await sweep('F', 'config', CANDIDATES.map((c) => c.name), modelSet, (v) => ({ promptVersion: '3', reasoningEffort: 'minimal', ...CANDIDATES.find((c) => c.name === v).o }), (v, mine) => {
      const ans = mine.filter((x) => x.expected === 'answer'); const nf = mine.filter((x) => x.expected === 'not_found');
      return { answer_rate: r2(avg(ans.map((x) => (x.type !== 'not_found' ? 1 : 0)))), not_found_accuracy: r2(avg(nf.map((x) => (x.type === 'not_found' ? 1 : 0)))) };
    });
    t.forEach((r) => { record('F', 'config', r.config, r); console.log(`     answers ${pct(r.answer_rate)} · not-found ${pct(r.not_found_accuracy)}`); });
    summary.experiments.F = { table: t };
  }

  // ---------------- recommendation ----------------
  const rec = {
    PROMPT_RAG_VERSION: summary.experiments.E1?.best ?? base.promptVersion,
    ...(summary.experiments.E2?.variable === 'reasoning_effort' ? { AZURE_OPENAI_REASONING_EFFORT: summary.experiments.E2.best } : { TEMPERATURE: summary.experiments.E2?.best ?? base.temperature }),
    CHUNK_SIZE_TOKENS: summary.experiments.E3?.best ?? base.chunkSize,
    TOP_K: summary.experiments.E4?.best ?? base.topK,
    SIMILARITY_THRESHOLD: summary.experiments.E6?.best ?? base.threshold,
  };
  summary.recommended = rec;
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));
  const logFile = path.join(__dirname, 'experiment-log.csv');
  const cols = ['date', 'run_id', 'experiment', 'variable', 'value', 'accuracy', 'behaviour_accuracy', 'retrieval_hit_rate', 'format_compliance', 'avg_total_tokens', 'avg_latency_ms', 'consistency_jaccard', 'avg_unique_answers_of_5', 'chunks', 'unsupported_statements', 'answers_with_unsupported', 'answer_rate', 'not_found_accuracy', 'pass_rate', 'conclusion'];
  const lines = logRows.map((r) => cols.map((c) => csvCell(r[c])).join(','));
  if (!fs.existsSync(logFile)) fs.writeFileSync(logFile, cols.join(',') + '\n');
  fs.appendFileSync(logFile, lines.join('\n') + '\n');
  if (!NO_DOCS) writeMarkdown(summary);
  console.log(`\nRecommended (computed — review before adopting): ${JSON.stringify(rec)}\nResults in eval/results/${runId}/ · log appended to eval/experiment-log.csv${NO_DOCS ? '' : ' · docs/05-experiments.md updated'}`);
}

function mdTable(rows) {
  if (!rows?.length) return '_not run_';
  const keys = Object.keys(rows[0]);
  return [`| ${keys.join(' | ')} |`, `|${keys.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${keys.map((k) => r[k] ?? '').join(' | ')} |`)].join('\n');
}
function writeMarkdown(s) {
  const f = path.join(root, 'docs', '05-experiments.md');
  const e = s.experiments;
  const block = `<!-- RESULTS:START (generated by eval/run-experiments.js — do not edit by hand) -->
### Latest run: ${s.runId}

Baseline: \`${JSON.stringify(s.baseline)}\`

**E1 · Prompt design** (best: v${e.E1?.best ?? '–'})\n\n${mdTable(e.E1?.table)}

**E2 · ${e.E2?.variable === 'reasoning_effort' ? 'Reasoning effort (gpt-5 models ignore temperature)' : 'Temperature'}** (best: ${e.E2?.best ?? '–'})\n\n${mdTable(e.E2?.table)}

**E3 · Chunk size** (best: ${e.E3?.best ?? '–'} tokens)\n\n${mdTable(e.E3?.table)}

**E4 · Top-k** (best: ${e.E4?.best ?? '–'})\n\n${mdTable(e.E4?.table)}

**E5 · Grounding**\n\n${mdTable(e.E5?.table)}

**E6 · Similarity threshold** (best: ${e.E6?.best ?? '–'})\n\n${mdTable(e.E6?.table)}

**Guardrail test set** — pass rate ${e.G ? pct(e.G.passRate) : 'n/a'}

**Computed recommendation:** \`${JSON.stringify(s.recommended)}\`
<!-- RESULTS:END -->`;
  let md = fs.readFileSync(f, 'utf8');
  md = /<!-- RESULTS:START[\s\S]*RESULTS:END -->/.test(md) ? md.replace(/<!-- RESULTS:START[\s\S]*RESULTS:END -->/, block) : `${md}\n\n${block}\n`;
  fs.writeFileSync(f, md);
}

main().catch((e) => { console.error(`\n${e.message}`); process.exit(1); });
