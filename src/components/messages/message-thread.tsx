'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ACCEPT_ATTRIBUTE, MAX_FILES_PER_MESSAGE, MAX_FILE_BYTES, MAX_MESSAGE_LENGTH } from '@/lib/storage/limits';
import type { AttachmentDTO, MessageDTO } from '@/modules/messaging/types';

type SenderOption = { value: string; label: string };
const POLL_MS = 4000;
const PREVIEW = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp']);

const size = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);

function Attachment({ a }: { a: AttachmentDTO }) {
  const isImage = a.mimeType.startsWith('image/');
  return (
    <div className="mt-2 rounded-md border border-stone-200 bg-white/60 p-2 text-sm text-stone-900 dark:border-stone-700 dark:bg-stone-900/60 dark:text-stone-100">
      {isImage && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/attachments/${a.id}?inline=1`} alt={a.fileName} loading="lazy" className="mb-2 max-h-48 rounded" />
      )}
      <p className="truncate font-medium">{a.fileName}</p>
      <p className="text-xs opacity-70">{a.mimeType} · {size(a.size)}</p>
      <div className="mt-1 flex gap-3">
        {PREVIEW.has(a.mimeType) && <a href={`/api/attachments/${a.id}?inline=1`} target="_blank" rel="noopener noreferrer" className="link">Preview</a>}
        <a href={`/api/attachments/${a.id}`} className="link">Download</a>
      </div>
    </div>
  );
}

export function MessageThread({ conversationId, initialMessages, currentUserId, senderOptions }: { conversationId: string; initialMessages: MessageDTO[]; currentUserId: string; senderOptions: SenderOption[] }) {
  const [messages, setMessages] = useState(initialMessages);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [sender, setSender] = useState(senderOptions[0]?.value ?? '');
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const lastAt = useRef<string | undefined>(initialMessages[initialMessages.length - 1]?.createdAt);
  const canSend = senderOptions.length > 0;

  const merge = useCallback((incoming: MessageDTO[]) => {
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const fresh = incoming.filter((m) => !seen.has(m.id));
      return fresh.length ? [...prev, ...fresh] : prev;
    });
  }, []);

  useEffect(() => {
    lastAt.current = messages[messages.length - 1]?.createdAt;
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  // Short polling keeps the transport swappable: replace with a WebSocket/SSE subscription that calls merge().
  useEffect(() => {
    const tick = async () => {
      if (document.hidden) return;
      try {
        const q = lastAt.current ? `?after=${encodeURIComponent(lastAt.current)}` : '';
        const res = await fetch(`/api/conversations/${conversationId}/messages${q}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { messages: MessageDTO[] };
        merge(body.messages);
        setOffline(false);
      } catch {
        setOffline(true);
      }
    };
    const id = setInterval(tick, POLL_MS);
    return () => clearInterval(id);
  }, [conversationId, merge]);

  function pickFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files, ...Array.from(list)];
    if (next.length > MAX_FILES_PER_MESSAGE) return setError(`You can attach at most ${MAX_FILES_PER_MESSAGE} files.`);
    const big = next.find((f) => f.size > MAX_FILE_BYTES);
    if (big) return setError(`"${big.name}" is larger than ${MAX_FILE_BYTES / 1048576} MB.`);
    setError(null);
    setFiles(next);
  }

  function send(e: React.FormEvent) {
    e.preventDefault();
    if (progress !== null || (!text.trim() && files.length === 0)) return;
    const fd = new FormData();
    fd.set('content', text);
    if (sender) fd.set('senderDepartmentId', sender);
    files.forEach((f) => fd.append('files', f));
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/conversations/${conversationId}/messages`);
    xhr.upload.onprogress = (ev) => ev.lengthComputable && setProgress(Math.round((ev.loaded / ev.total) * 100));
    xhr.onload = () => {
      setProgress(null);
      let body: { message?: MessageDTO; error?: string } = {};
      try { body = JSON.parse(xhr.responseText); } catch { /* non-JSON error page */ }
      if (xhr.status >= 200 && xhr.status < 300 && body.message) {
        merge([body.message]);
        setText('');
        setFiles([]);
      } else setError(body.error ?? 'The message could not be sent.');
    };
    xhr.onerror = () => { setProgress(null); setError('Network error. Check your connection and try again.'); };
    setError(null);
    setProgress(0);
    xhr.send(fd);
  }

  return (
    <div className="card flex h-[70vh] flex-col p-0">
      <div className="flex-1 space-y-3 overflow-y-auto p-4" role="log" aria-live="polite" aria-label="Messages">
        {messages.length === 0 && <p className="muted py-10 text-center">No messages yet. Say hello below.</p>}
        {messages.map((m) => {
          const mine = m.sender.id === currentUserId;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-lg px-3 py-2 sm:max-w-[70%] ${mine ? 'bg-teal-700 text-white' : 'bg-stone-100 dark:bg-stone-800'}`}>
                <p className="text-xs opacity-80">{m.sender.name}{m.senderDepartment ? ` · for ${m.senderDepartment}` : ''}</p>
                {m.content && <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">{m.content}</p>}
                {m.attachments.map((a) => <Attachment key={a.id} a={a} />)}
                <p suppressHydrationWarning className="mt-1 text-right text-[11px] opacity-70">{new Date(m.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p>
              </div>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>

      {offline && <p role="status" className="border-t border-amber-300 bg-amber-50 px-4 py-1 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">You appear to be offline. Retrying…</p>}

      {canSend ? (
        <form onSubmit={send} className="space-y-2 border-t border-stone-200 p-3 dark:border-stone-800">
          {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
          {senderOptions.length > 1 && (
            <label className="flex items-center gap-2 text-sm">Send as
              <select value={sender} onChange={(e) => setSender(e.target.value)} className="input w-auto">{senderOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
            </label>
          )}
          {files.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-full bg-stone-100 px-3 py-1 text-xs dark:bg-stone-800">
                  {f.name} ({size(f.size)})
                  <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>×</button>
                </li>
              ))}
            </ul>
          )}
          {progress !== null && <div role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded bg-stone-200 dark:bg-stone-800"><div className="h-full bg-teal-600 transition-all" style={{ width: `${progress}%` }} /></div>}
          <div className="flex items-end gap-2">
            <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_MESSAGE_LENGTH} rows={2} placeholder="Write a message" aria-label="Message" className="input" onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(e); }} />
            <label className="btn-secondary cursor-pointer">Attach<input type="file" multiple hidden accept={ACCEPT_ATTRIBUTE} onChange={(e) => { pickFiles(e.target.files); e.target.value = ''; }} /></label>
            <button disabled={progress !== null} className="btn-primary">{progress !== null ? 'Sending…' : 'Send'}</button>
          </div>
        </form>
      ) : (
        <p className="muted border-t border-stone-200 p-4 dark:border-stone-800">You can read this conversation but are not a participant who can reply.</p>
      )}
    </div>
  );
}
