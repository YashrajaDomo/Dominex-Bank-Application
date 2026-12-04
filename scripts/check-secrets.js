#!/usr/bin/env node
/**
 * Secret scan for the repository.
 *   node scripts/check-secrets.js
 *
 * 1. .env must be git-ignored and must never appear in history.
 * 2. Every tracked file (and every blob in history) is scanned for common secret patterns.
 * 3. The real values in your local .env (keys, connection string, JWT secret, passwords) must not occur in any
 *    tracked file or in history.
 * Exit code 1 if anything is found. Prints locations only, never the secret itself.
 */
'use strict';
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const git = (args) => execSync(`git ${args}`, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
let problems = 0;
const fail = (msg) => { problems += 1; console.log(`  FAIL ${msg}`); };
const pass = (msg) => console.log(`  ok   ${msg}`);

console.log('1. .env handling');
try { git('check-ignore -q .env'); pass('.env is git-ignored'); } catch { fail('.env is NOT ignored'); }
git('ls-files .env').trim() ? fail('.env is tracked') : pass('.env is not tracked');
git('log --all --format=%H -- .env').trim() ? fail('.env appears in git history') : pass('.env never committed');
git('ls-files .env.example').trim() ? pass('.env.example (placeholders) is tracked') : fail('.env.example missing');

const PATTERNS = {
  'Azure storage account key': /AccountKey=[A-Za-z0-9+/]{40,}={0,2}/,
  'Azure connection string with key': /DefaultEndpointsProtocol=https;AccountName=\w+;AccountKey=(?!<)/,
  'Private key block': /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  'JWT token': /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  'OpenAI-style key': /\bsk-[A-Za-z0-9]{32,}/,
  'GitHub token': /\bgh[pousr]_[A-Za-z0-9]{36,}/,
  'Azure SAS signature': /[?&]sig=[A-Za-z0-9%]{30,}/,
};
const SKIP = /(^|\/)(package-lock\.json|.*\.(png|jpg|jpeg|gif|pdf|docx|woff2?|ico))$/i;

const envFile = path.join(root, '.env');
const localSecrets = [];
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^(\w*(?:KEY|SECRET|TOKEN|PASSWORD|CONNECTION_STRING)\w*)=(.+)$/.exec(line);
    if (m && m[2].length >= 12 && !/^<|change-me|example/i.test(m[2])) localSecrets.push([m[1], m[2]]);
  }
}

console.log(`2. Tracked files: secret patterns and the ${localSecrets.length} real values from local .env`);
const files = git('ls-files').split('\n').filter(Boolean).filter((f) => !SKIP.test(f));
let scanned = 0;
for (const f of files) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) continue;
  const text = fs.readFileSync(p, 'utf8');
  scanned += 1;
  for (const [name, re] of Object.entries(PATTERNS)) if (re.test(text)) fail(`${f}: ${name}`);
  for (const [name, value] of localSecrets) if (text.includes(value)) fail(`${f}: contains the value of ${name}`);
}
pass(`${scanned} tracked text files scanned`);

console.log('3. Git history: every blob ever committed');
const revs = git('rev-list --all').split(/\r?\n/).filter(Boolean);
const objects = git('rev-list --all --objects').split(/\r?\n/).filter(Boolean).map((l) => { const i = l.indexOf(' '); return i < 0 ? null : [l.slice(0, i), l.slice(i + 1)]; }).filter(Boolean).filter(([, f]) => f && !SKIP.test(f));
const seen = new Set();
let hits = 0;
let blobs = 0;
for (const [sha, f] of objects) {
  if (seen.has(sha)) continue;
  seen.add(sha);
  let text;
  try { if (git(`cat-file -t ${sha}`).trim() !== 'blob') continue; text = git(`cat-file -p ${sha}`); } catch { continue; }
  blobs += 1;
  for (const [name, re] of Object.entries(PATTERNS)) if (re.test(text)) { hits += 1; fail(`history ${f} (${sha.slice(0, 8)}): ${name}`); }
  for (const [name, value] of localSecrets) if (text.includes(value)) { hits += 1; fail(`history ${f} (${sha.slice(0, 8)}): value of ${name}`); }
}
if (!hits) pass(`${revs.length} commits, ${blobs} historical file versions: no secret values or patterns`);

console.log(problems ? `\n${problems} problem(s) found` : '\nNo secrets in the repository.');
process.exit(problems ? 1 : 0);
