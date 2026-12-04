'use strict';
// Versioned prompt templates live in /prompts as "<id>.v<version>.md" files with a small front-matter
// header and "## <section>" blocks: system, example_user, example_assistant (repeatable), user.
const fs = require('node:fs');
const path = require('node:path');
const { config } = require('./config');

const cache = new Map();

function parseTemplate(raw, file) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!m) throw new Error(`Prompt ${file} is missing front matter`);
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([\w]+):\s*(.*)$/);
    if (kv) meta[kv[1]] = /^-?\d+(\.\d+)?$/.test(kv[2]) ? Number(kv[2]) : kv[2].replace(/^["']|["']$/g, '');
  }
  const sections = [];
  const re = /^##\s+(\w+)\s*$/gm;
  let match; let last = null;
  while ((match = re.exec(m[2]))) {
    if (last) sections.push({ name: last.name, text: m[2].slice(last.end, match.index).trim() });
    last = { name: match[1], end: re.lastIndex };
  }
  if (last) sections.push({ name: last.name, text: m[2].slice(last.end).trim() });
  const system = sections.find((s) => s.name === 'system')?.text;
  const user = sections.find((s) => s.name === 'user')?.text;
  if (!system || !user) throw new Error(`Prompt ${file} needs "## system" and "## user" sections`);
  const examples = [];
  for (const s of sections) {
    if (s.name === 'example_user') examples.push({ role: 'user', content: s.text });
    if (s.name === 'example_assistant') examples.push({ role: 'assistant', content: s.text });
  }
  return { ...meta, ref: `${meta.id}@${meta.version}`, system, user, examples, file };
}

function load(id, version) {
  const key = `${id}@${version}`;
  if (cache.has(key) && process.env.NODE_ENV === 'production') return cache.get(key);
  const file = path.join(config.prompts.dir, `${id}.v${version}.md`);
  if (!fs.existsSync(file)) throw new Error(`Prompt template not found: ${id} v${version}`);
  const t = parseTemplate(fs.readFileSync(file, 'utf8'), path.basename(file));
  cache.set(key, t);
  return t;
}

function list() {
  if (!fs.existsSync(config.prompts.dir)) return [];
  return fs.readdirSync(config.prompts.dir).filter((f) => /\.v\d+\.md$/.test(f)).map((f) => {
    const t = parseTemplate(fs.readFileSync(path.join(config.prompts.dir, f), 'utf8'), f);
    return { id: t.id, version: t.version, ref: t.ref, description: t.description, file: f };
  });
}

const render = (text, vars) => text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (vars[k] ?? ''));

/** Builds the messages array: system, few-shot examples, then the user turn. */
function build(template, vars) {
  return [
    { role: 'system', content: render(template.system, vars) },
    ...template.examples.map((e) => ({ role: e.role, content: render(e.content, vars) })),
    { role: 'user', content: render(template.user, vars) },
  ];
}

module.exports = { load, list, build, render, parseTemplate };
