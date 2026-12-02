import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth/current-user';
import { UnauthorizedError } from '@/lib/errors';
import { apiError } from '@/lib/http';
import { objectId } from '@/lib/validation';
import { sendMessageSchema } from '@/modules/messaging/schemas';
import { listMessages, sendMessage } from '@/modules/messaging/service';

type Ctx = { params: { id: string } };

/** GET /api/conversations/:id/messages?after=ISO  — incremental fetch used for polling. */
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const user = await getCurrentUser();
    if (!user) throw new UnauthorizedError();
    const id = objectId.parse(params.id);
    const messages = await listMessages(user, id, req.nextUrl.searchParams.get('after'));
    return NextResponse.json({ messages });
  } catch (e) {
    return apiError(e);
  }
}

/** POST multipart/form-data: content, senderDepartmentId?, files[] */
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const user = await getCurrentUser();
    if (!user) throw new UnauthorizedError();
    const id = objectId.parse(params.id);
    const fd = await req.formData();
    const parsed = sendMessageSchema.parse({ content: fd.get('content') ?? '', senderDepartmentId: fd.get('senderDepartmentId') ?? undefined });
    const files = fd.getAll('files').filter((f): f is File => f instanceof File && f.size > 0);
    const message = await sendMessage(user, id, { content: parsed.content, senderDepartmentId: parsed.senderDepartmentId, files });
    return NextResponse.json({ message }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
