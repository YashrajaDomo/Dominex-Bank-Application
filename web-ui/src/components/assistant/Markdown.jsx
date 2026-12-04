import { Fragment } from 'react';

/** Inline: **bold**, __bold__, `code`, *italic* — rendered as React nodes (no HTML injection). */
function inline(text, keyBase = 'i') {
  const parts = String(text).split(/(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`)/g);
  return parts.map((p, i) => {
    const k = `${keyBase}-${i}`;
    if (!p) return null;
    if ((p.startsWith('**') && p.endsWith('**')) || (p.startsWith('__') && p.endsWith('__')))
      return (
        <strong key={k} className="font-semibold text-ink-900 dark:text-white">
          {p.slice(2, -2)}
        </strong>
      );
    if (p.startsWith('`') && p.endsWith('`'))
      return (
        <code key={k} className="rounded bg-ink-100 px-1 py-0.5 font-mono text-[0.85em] dark:bg-ink-800">
          {p.slice(1, -1)}
        </code>
      );
    if (p.length > 2 && p.startsWith('*') && p.endsWith('*')) return <em key={k}>{p.slice(1, -1)}</em>;
    return <Fragment key={k}>{p}</Fragment>;
  });
}

/** Block-level: paragraphs, bullet / numbered lists, simple headings. */
export function parseBlocks(src) {
  const lines = String(src || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let para = [];
  let list = null;
  const flushPara = () => {
    if (para.length) blocks.push({ type: 'p', text: para.join(' ') });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push(list);
    list = null;
  };
  for (const raw of lines) {
    const line = raw.trim();
    const ul = /^[-*•]\s+(.*)$/.exec(line);
    const ol = /^(\d+)[.)]\s+(.*)$/.exec(line);
    const h = /^#{1,4}\s+(.*)$/.exec(line);
    if (!line) {
      flushPara();
      flushList();
    } else if (ul || ol) {
      flushPara();
      const kind = ul ? 'ul' : 'ol';
      if (!list || list.type !== kind) {
        flushList();
        list = { type: kind, items: [] };
      }
      list.items.push(ul ? ul[1] : ol[2]);
    } else if (h) {
      flushPara();
      flushList();
      blocks.push({ type: 'h', text: h[1] });
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return blocks;
}

export default function Markdown({ children, className = '' }) {
  const blocks = parseBlocks(children);
  return (
    <div className={`space-y-2.5 text-sm leading-relaxed text-ink-700 dark:text-ink-200 ${className}`}>
      {blocks.map((b, i) => {
        if (b.type === 'h') return <p key={i} className="font-semibold text-ink-900 dark:text-white">{inline(b.text, i)}</p>;
        if (b.type === 'ul')
          return (
            <ul key={i} className="space-y-1 pl-1">
              {b.items.map((it, j) => (
                <li key={j} className="flex gap-2">
                  <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" aria-hidden />
                  <span>{inline(it, `${i}-${j}`)}</span>
                </li>
              ))}
            </ul>
          );
        if (b.type === 'ol')
          return (
            <ol key={i} className="list-decimal space-y-1 pl-5 marker:text-ink-400">
              {b.items.map((it, j) => (
                <li key={j}>{inline(it, `${i}-${j}`)}</li>
              ))}
            </ol>
          );
        return <p key={i}>{inline(b.text, i)}</p>;
      })}
    </div>
  );
}
