import { useRef, useState } from 'react';
import { CloudUpload, FileText } from 'lucide-react';
import { formatBytes } from '../../lib/format';

const ACCEPT = ['.pdf', '.docx', '.txt'];
const MAX = 10 * 1024 * 1024;

export function validateFile(file) {
  const ext = '.' + String(file.name).split('.').pop().toLowerCase();
  if (!ACCEPT.includes(ext)) return `${file.name}: only PDF, DOCX or TXT files are supported`;
  if (file.size > MAX) return `${file.name}: ${formatBytes(file.size)} exceeds the 10 MB limit`;
  if (file.size === 0) return `${file.name}: file is empty`;
  return null;
}

/** Drag-and-drop / click-to-browse upload zone with per-file progress. */
export default function Dropzone({ onFiles, uploads = [] }) {
  const [over, setOver] = useState(false);
  const input = useRef(null);
  const busy = uploads.some((u) => u.state === 'uploading');

  const handle = (list) => {
    const files = Array.from(list || []);
    if (files.length) onFiles(files);
  };

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload documents: drop files here or press Enter to browse"
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.current?.click())}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          handle(e.dataTransfer.files);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-all ${
          over ? 'scale-[1.01] border-brand-500 bg-brand-50/70 dark:bg-brand-500/10' : 'border-ink-200 hover:border-ink-300 hover:bg-ink-50/60 dark:border-ink-700 dark:hover:bg-ink-850'
        }`}
      >
        <span className={`mb-3 flex h-12 w-12 items-center justify-center rounded-2xl ${over ? 'bg-brand-500 text-white' : 'bg-ink-100 text-ink-500 dark:bg-ink-800'}`}>
          <CloudUpload className="h-6 w-6" aria-hidden />
        </span>
        <p className="text-sm font-semibold text-ink-900 dark:text-white">{over ? 'Drop to upload' : 'Drag & drop policy documents'}</p>
        <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">
          or <span className="font-medium text-brand-700 underline underline-offset-2 dark:text-brand-300">browse</span> · PDF, DOCX, TXT up to 10 MB
        </p>
        <input
          ref={input}
          type="file"
          multiple
          accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
          className="sr-only"
          tabIndex={-1}
          disabled={busy}
          onChange={(e) => {
            handle(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
      {uploads.length > 0 && (
        <ul className="mt-3 space-y-2" aria-live="polite">
          {uploads.map((u) => (
            <li key={u.id} className="flex items-center gap-3 rounded-xl border border-ink-900/[0.07] px-3 py-2 dark:border-white/[0.08]">
              <FileText className="h-4 w-4 shrink-0 text-ink-400" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="flex justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-ink-800 dark:text-ink-100">{u.name}</span>
                  <span className={u.state === 'error' ? 'text-red-600' : u.state === 'done' ? 'text-brand-600' : 'text-ink-400'}>
                    {u.state === 'error' ? 'Failed' : u.state === 'done' ? 'Uploaded' : `${u.progress}%`}
                  </span>
                </div>
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800">
                  <div
                    className={`h-full rounded-full transition-all ${u.state === 'error' ? 'bg-red-500' : 'bg-brand-500'}`}
                    style={{ width: `${u.state === 'error' ? 100 : u.progress}%` }}
                  />
                </div>
                {u.error && <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">{u.error}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
