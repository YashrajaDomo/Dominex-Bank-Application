import { useState } from 'react';
import { Database, Download, FileText, FolderOpen, Layers, Play, RefreshCw, RotateCw, Trash2 } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Skeleton, { SkeletonRows } from '../../components/ui/Skeleton';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Dropzone, { validateFile } from '../../components/admin/Dropzone';
import IngestResults from '../../components/admin/IngestResults';
import { useAsync } from '../../hooks/useAsync';
import { useToast } from '../../context/ToastContext';
import { AI, Documents } from '../../lib/api';
import { formatBytes, formatDateTime, formatNumber, timeAgo } from '../../lib/format';
import { normalizeIngestResult, normalizeIngestStatus } from '../../lib/normalize';
import { uuid } from '../../lib/uuid';

const TYPE_LABEL = (ct = '', name = '') => {
  if (/pdf/i.test(ct) || /\.pdf$/i.test(name)) return 'PDF';
  if (/word|docx/i.test(ct) || /\.docx$/i.test(name)) return 'DOCX';
  if (/text/i.test(ct) || /\.txt$/i.test(name)) return 'TXT';
  return ct || '—';
};

function StatusCard({ status }) {
  const { data, loading, error, reload } = status;
  const s = data ? normalizeIngestStatus(data) : null;
  return (
    <Card>
      <CardHeader
        title="Vector index"
        subtitle="Live statistics from the knowledge collection"
        icon={Layers}
        action={<Button variant="ghost" size="icon" icon={RefreshCw} onClick={() => reload()} aria-label="Refresh index status" />}
      />
      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-16" rounded="rounded-xl" />
          <Skeleton className="h-24" rounded="rounded-xl" />
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={reload} compact />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-ink-50 p-3 dark:bg-ink-850">
              <dt className="text-xs text-ink-500 dark:text-ink-400">Collection</dt>
              <dd className="truncate font-mono text-sm font-semibold text-ink-900 dark:text-white" title={s.collection}>{s.collection}</dd>
            </div>
            <div className="rounded-xl bg-ink-50 p-3 dark:bg-ink-850">
              <dt className="text-xs text-ink-500 dark:text-ink-400">Total vectors</dt>
              <dd className="text-sm font-semibold tabular-nums text-ink-900 dark:text-white">{formatNumber(s.points)}</dd>
            </div>
            <div className="col-span-2 rounded-xl bg-ink-50 p-3 dark:bg-ink-850">
              <dt className="text-xs text-ink-500 dark:text-ink-400">Last run</dt>
              <dd className="text-sm font-semibold text-ink-900 dark:text-white">
                {s.lastRun ? `${formatDateTime(s.lastRun)} (${timeAgo(s.lastRun)})` : 'Never'}
                {s.status && <Badge tone="info" className="ml-2">{String(s.status)}</Badge>}
              </dd>
            </div>
          </dl>
          <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-ink-400">Chunks per document</p>
          {s.docs.length === 0 ? (
            <p className="text-sm text-ink-500">Nothing indexed yet. Upload documents and run ingestion.</p>
          ) : (
            <ul className="space-y-2">
              {s.docs.map((d) => {
                const max = Math.max(...s.docs.map((x) => Number(x.chunks) || 0), 1);
                return (
                  <li key={d.name}>
                    <div className="flex justify-between gap-2 text-xs">
                      <span className="truncate text-ink-700 dark:text-ink-200">{d.name}</span>
                      <span className="tabular-nums font-medium text-ink-900 dark:text-white">{formatNumber(d.chunks)}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800">
                      <div className="h-full rounded-full bg-brand-500" style={{ width: `${((Number(d.chunks) || 0) / max) * 100}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </Card>
  );
}

export default function KnowledgeBase() {
  const toast = useToast();
  const docs = useAsync(() => Documents.list(), []);
  const status = useAsync(() => AI.ingestStatus(), []);
  const [uploads, setUploads] = useState([]);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [ingesting, setIngesting] = useState(null); // 'run' | 'force'
  const [confirmForce, setConfirmForce] = useState(false);
  const [result, setResult] = useState(null);
  const [downloading, setDownloading] = useState(null);

  const list = Array.isArray(docs.data) ? docs.data : docs.data?.items || [];

  const onFiles = async (files) => {
    for (const file of files) {
      const id = uuid();
      const err = validateFile(file);
      if (err) {
        setUploads((u) => [...u, { id, name: file.name, state: 'error', progress: 0, error: err }]);
        continue;
      }
      setUploads((u) => [...u, { id, name: file.name, state: 'uploading', progress: 0 }]);
      try {
        await Documents.upload(file, (p) => setUploads((u) => u.map((x) => (x.id === id ? { ...x, progress: p } : x))));
        setUploads((u) => u.map((x) => (x.id === id ? { ...x, state: 'done', progress: 100 } : x)));
        toast.success('Document uploaded', `${file.name} — run ingestion to index it.`);
      } catch (e) {
        setUploads((u) => u.map((x) => (x.id === id ? { ...x, state: 'error', error: e.message } : x)));
        toast.error(e, `Upload failed: ${file.name}`);
      }
    }
    docs.reload({ silent: true });
    setTimeout(() => setUploads((u) => u.filter((x) => x.state !== 'done')), 4000);
  };

  const doDelete = async () => {
    setDeleting(true);
    try {
      await Documents.remove(toDelete.name);
      toast.success('Document deleted', `${toDelete.name} was removed. Run ingestion to drop its vectors.`);
      docs.setData((d) => (Array.isArray(d) ? d.filter((x) => x.name !== toDelete.name) : d));
      setToDelete(null);
    } catch (e) {
      toast.error(e, 'Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  const ingest = async (force) => {
    setConfirmForce(false);
    setIngesting(force ? 'force' : 'run');
    setResult(null);
    try {
      const res = await AI.ingest(force);
      setResult({ ...normalizeIngestResult(res), force });
      toast.success(force ? 'Re-ingestion finished' : 'Ingestion finished');
      status.reload({ silent: true });
    } catch (e) {
      toast.error(e, 'Ingestion failed');
    } finally {
      setIngesting(null);
    }
  };

  const download = async (name) => {
    setDownloading(name);
    try {
      await Documents.download(name);
    } catch (e) {
      toast.error(e, 'Download failed');
    } finally {
      setDownloading(null);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Knowledge base"
        description="Policy documents that ground the assistant's answers."
        actions={
          <>
            <Button variant="secondary" icon={RotateCw} onClick={() => setConfirmForce(true)} loading={ingesting === 'force'} loadingText="Re-ingesting…" disabled={!!ingesting}>
              Force re-ingest
            </Button>
            <Button variant="accent" icon={Play} onClick={() => ingest(false)} loading={ingesting === 'run'} loadingText="Ingesting…" disabled={!!ingesting}>
              Run ingestion
            </Button>
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          {(ingesting || result) && (
            <Card>
              <CardHeader title="Ingestion run" icon={Database} />
              {ingesting ? (
                <div className="flex items-center gap-3 py-6 text-sm text-ink-500" role="status">
                  <span className="relative flex h-3 w-3">
                    <span className="absolute h-full w-full animate-ping rounded-full bg-brand-400 opacity-60" />
                    <span className="relative h-3 w-3 rounded-full bg-brand-500" />
                  </span>
                  Chunking, embedding and indexing documents… this can take a minute.
                </div>
              ) : (
                <IngestResults result={result} force={result.force} />
              )}
            </Card>
          )}

          <Card>
            <CardHeader title="Upload documents" subtitle="New and changed files are picked up on the next ingestion run." icon={FolderOpen} />
            <Dropzone onFiles={onFiles} uploads={uploads} />
          </Card>

          <Card padded={false}>
            <div className="flex items-center justify-between p-5 sm:p-6">
              <div>
                <h2 className="text-base font-semibold text-ink-900 dark:text-white">Documents</h2>
                <p className="text-sm text-ink-500 dark:text-ink-400">{list.length} file{list.length === 1 ? '' : 's'} in storage</p>
              </div>
              <Button variant="ghost" size="icon" icon={RefreshCw} onClick={() => docs.reload()} aria-label="Refresh documents" />
            </div>
            {docs.loading ? (
              <div className="px-6 pb-6">
                <SkeletonRows rows={4} />
              </div>
            ) : docs.error ? (
              <ErrorState error={docs.error} onRetry={docs.reload} compact />
            ) : list.length === 0 ? (
              <EmptyState icon={FileText} title="No documents yet" description="Upload your fee schedule, account terms or FAQs to teach the assistant." compact />
            ) : (
              <div className="relative overflow-x-auto border-t border-ink-900/[0.07] dark:border-white/[0.08]">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="eyebrow whitespace-nowrap text-left text-ink-400">
                    <tr>
                      <th scope="col" className="px-5 py-3 font-medium">Name</th>
                      <th scope="col" className="px-5 py-3 font-medium">Type</th>
                      <th scope="col" className="px-5 py-3 text-right font-medium">Size</th>
                      <th scope="col" className="px-5 py-3 font-medium">Last modified</th>
                      <th scope="col" className="px-5 py-3 text-right font-medium"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-900/[0.06] dark:divide-white/[0.06]">
                    {list.map((d) => (
                      <tr key={d.name} className="hover:bg-ink-50/60 dark:hover:bg-ink-850/60">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-500 dark:bg-red-500/10">
                              <FileText className="h-4 w-4" aria-hidden />
                            </span>
                            <span className="font-medium text-ink-900 dark:text-white">{d.name}</span>
                          </div>
                        </td>
                        <td className="px-5 py-3"><Badge>{TYPE_LABEL(d.contentType, d.name)}</Badge></td>
                        <td className="whitespace-nowrap px-5 py-3 text-right tabular-nums text-ink-600 dark:text-ink-300">{formatBytes(d.size)}</td>
                        <td className="whitespace-nowrap px-5 py-3 text-ink-500 dark:text-ink-400">{formatDateTime(d.lastModified)}</td>
                        <td className="px-5 py-3">
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="icon" icon={Download} loading={downloading === d.name} onClick={() => download(d.name)} aria-label={`Download ${d.name}`} />
                            <Button variant="danger-ghost" size="icon" icon={Trash2} onClick={() => setToDelete(d)} aria-label={`Delete ${d.name}`} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div>
          <StatusCard status={status} />
        </div>
      </div>

      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={doDelete}
        loading={deleting}
        title="Delete document?"
        description={toDelete ? `“${toDelete.name}” will be permanently removed from storage.` : ''}
        confirmText="Delete"
      >
        <p className="text-sm text-ink-500 dark:text-ink-400">Its vectors are removed from the index on the next ingestion run.</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmForce}
        onClose={() => setConfirmForce(false)}
        onConfirm={() => ingest(true)}
        title="Force re-ingest everything?"
        description="All documents will be re-chunked and re-embedded, even if unchanged."
        confirmText="Re-ingest all"
        tone="primary"
      >
        <p className="text-sm text-ink-500 dark:text-ink-400">This consumes embedding tokens and may take a few minutes for large libraries.</p>
      </ConfirmDialog>
    </>
  );
}
