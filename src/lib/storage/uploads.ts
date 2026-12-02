import { ValidationError } from '@/lib/errors';
import { MAX_FILES_PER_MESSAGE, MAX_FILE_BYTES } from './limits';

export type PreparedUpload = { fileName: string; mimeType: string; size: number; buffer: Buffer };

const PDF = [0x25, 0x50, 0x44, 0x46];
const PNG = [0x89, 0x50, 0x4e, 0x47];
const JPG = [0xff, 0xd8, 0xff];
const GIF = [0x47, 0x49, 0x46, 0x38];
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const OLE = [0xd0, 0xcf, 0x11, 0xe0];
const RIFF = [0x52, 0x49, 0x46, 0x46];

/** Allow-list: extension -> canonical MIME + required magic bytes (null = plain text). */
const ALLOWED: Record<string, { mime: string; magic: number[] | null }> = {
  pdf: { mime: 'application/pdf', magic: PDF },
  png: { mime: 'image/png', magic: PNG },
  jpg: { mime: 'image/jpeg', magic: JPG },
  jpeg: { mime: 'image/jpeg', magic: JPG },
  gif: { mime: 'image/gif', magic: GIF },
  webp: { mime: 'image/webp', magic: RIFF },
  txt: { mime: 'text/plain', magic: null },
  csv: { mime: 'text/csv', magic: null },
  doc: { mime: 'application/msword', magic: OLE },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: ZIP },
  xls: { mime: 'application/vnd.ms-excel', magic: OLE },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', magic: ZIP },
};

export const INLINE_PREVIEW_MIME = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp']);

const startsWith = (buf: Buffer, sig: number[]) => sig.every((b, i) => buf[i] === b);

function sanitizeName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  // eslint-disable-next-line no-control-regex
  return base.replace(/[\u0000-\u001f"<>|:*?]/g, '_').slice(-150) || 'file';
}

/** Validates count, size, extension and file signature. The client-declared MIME type is never trusted. */
export async function prepareUploads(files: File[]): Promise<PreparedUpload[]> {
  if (files.length > MAX_FILES_PER_MESSAGE) {
    throw new ValidationError(`You can attach at most ${MAX_FILES_PER_MESSAGE} files per message`);
  }
  const out: PreparedUpload[] = [];
  for (const file of files) {
    const fileName = sanitizeName(file.name);
    if (file.size === 0) throw new ValidationError(`"${fileName}" is empty`);
    if (file.size > MAX_FILE_BYTES) throw new ValidationError(`"${fileName}" exceeds the ${MAX_FILE_BYTES / 1048576} MB limit`);
    const ext = fileName.includes('.') ? fileName.split('.').pop()!.toLowerCase() : '';
    const rule = ALLOWED[ext];
    if (!rule) throw new ValidationError(`"${fileName}" has an unsupported file type`);
    const buffer = Buffer.from(await file.arrayBuffer());
    if (rule.magic ? !startsWith(buffer, rule.magic) : buffer.includes(0)) {
      throw new ValidationError(`"${fileName}" does not match its file type`);
    }
    out.push({ fileName, mimeType: rule.mime, size: buffer.length, buffer });
  }
  return out;
}
