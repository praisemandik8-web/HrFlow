import { type NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth/current-user';
import { UnauthorizedError } from '@/lib/errors';
import { apiError } from '@/lib/http';
import { storage } from '@/lib/storage';
import { INLINE_PREVIEW_MIME } from '@/lib/storage/uploads';
import { objectId } from '@/lib/validation';
import { getAttachmentForUser } from '@/modules/messaging/service';

/**
 * Authenticated, authorised file delivery. Storage keys are never exposed and the
 * files are never served statically, so guessing a URL gets an attacker nothing.
 * ?inline=1 previews images/PDFs in a sandbox; everything else is a forced download.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getCurrentUser();
    if (!user) throw new UnauthorizedError();
    const att = await getAttachmentForUser(user, objectId.parse(params.id));
    const data = await storage.read(att.storageKey);
    const inline = req.nextUrl.searchParams.get('inline') === '1' && INLINE_PREVIEW_MIME.has(att.mimeType);
    const ascii = att.fileName.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
    return new Response(new Uint8Array(data), {
      headers: {
        'Content-Type': att.mimeType,
        'Content-Length': String(att.size),
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(att.fileName)}`,
        'X-Content-Type-Options': 'nosniff',
        // Chrome's PDF viewer cannot run inside a CSP sandbox, so only sandbox non-PDF previews.
        'Content-Security-Policy': att.mimeType === 'application/pdf' ? "default-src 'none'" : "sandbox; default-src 'none'; img-src 'self' data:",
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (e) {
    return apiError(e);
  }
}
