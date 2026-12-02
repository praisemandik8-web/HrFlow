import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import type { SessionUser } from '@/lib/auth/current-user';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '@/lib/errors';
import { storage } from '@/lib/storage';
import { prepareUploads, type PreparedUpload } from '@/lib/storage/uploads';
import { audit } from '@/modules/audit/service';
import { messageContentSchema } from './schemas';
import type { MessageDTO } from './types';
import { canAccessConversation, canSpeakFor, speakableDepartmentIds, visibleDepartmentIds } from './visibility';

export type Party = { type: 'EMPLOYEE' | 'DEPARTMENT'; id: string };

const conversationInclude = {
  participants: {
    include: {
      employee: { select: { id: true, fullName: true, status: true } },
      department: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.ConversationInclude;

const messageInclude = {
  sender: { select: { id: true, fullName: true } },
  senderDepartment: { select: { name: true } },
  attachments: { select: { id: true, fileName: true, mimeType: true, size: true } },
} satisfies Prisma.MessageInclude;

type ConversationFull = Prisma.ConversationGetPayload<{ include: typeof conversationInclude }>;

const toDTO = (m: Prisma.MessageGetPayload<{ include: typeof messageInclude }>): MessageDTO => ({
  id: m.id,
  content: m.content,
  createdAt: m.createdAt.toISOString(),
  sender: { id: m.sender.id, name: m.sender.fullName },
  senderDepartment: m.senderDepartment?.name ?? null,
  attachments: m.attachments,
});

/** Human label from the viewer's perspective, e.g. "Alice" or "Recruitment ↔ Operations". */
export function conversationLabel(conv: ConversationFull, viewerId: string): string {
  const names = conv.participants
    .filter((p) => p.employeeId !== viewerId || conv.participants.length === 1)
    .map((p) => p.employee?.fullName ?? p.department?.name ?? 'Unknown');
  return names.join(' ↔ ') || 'Conversation';
}

async function loadAccessible(user: SessionUser, id: string): Promise<ConversationFull> {
  const conv = await db.conversation.findUnique({ where: { id }, include: conversationInclude });
  // Same error for "missing" and "forbidden" so existence of private threads is not leaked.
  if (!conv || !canAccessConversation(user, conv, await visibleDepartmentIds(user))) {
    throw new NotFoundError('Conversation not found');
  }
  return conv;
}

export async function listConversations(user: SessionUser, limit = 50) {
  const visible = await visibleDepartmentIds(user);
  const convs = await db.conversation.findMany({
    where: {
      OR: [
        { participants: { some: { employeeId: user.id } } },
        user.role === 'ADMIN'
          ? { kind: 'DEPARTMENTAL' }
          : { kind: 'DEPARTMENTAL', participants: { some: { departmentId: { in: visible } } } },
      ],
    },
    orderBy: { lastMessageAt: 'desc' },
    take: limit,
    include: {
      ...conversationInclude,
      messages: { orderBy: { createdAt: 'desc' }, take: 1, include: { sender: { select: { fullName: true } } } },
    },
  });
  return convs.map((c) => ({
    id: c.id,
    kind: c.kind,
    label: conversationLabel(c, user.id),
    lastMessageAt: c.lastMessageAt,
    preview: c.messages[0] ? { text: c.messages[0].content, sender: c.messages[0].sender.fullName } : null,
  }));
}

export async function getConversationForUser(user: SessionUser, id: string) {
  const conv = await loadAccessible(user, id);
  const speakable = await speakableDepartmentIds(user);
  const isParticipant = conv.participants.some((p) => p.employeeId === user.id);
  const senderOptions: { value: string; label: string }[] = [];
  if (isParticipant) senderOptions.push({ value: '', label: 'Myself' });
  for (const p of conv.participants) {
    if (p.departmentId && p.department && (speakable === 'ALL' || speakable.includes(p.departmentId))) {
      senderOptions.push({ value: p.departmentId, label: `${p.department.name} (department)` });
    }
  }
  return { id: conv.id, kind: conv.kind, label: conversationLabel(conv, user.id), senderOptions };
}

export async function listMessages(user: SessionUser, conversationId: string, after?: string | null): Promise<MessageDTO[]> {
  await loadAccessible(user, conversationId);
  const afterDate = after ? new Date(after) : undefined;
  if (afterDate && Number.isNaN(afterDate.getTime())) throw new ValidationError('Invalid cursor');
  const rows = await db.message.findMany({
    where: { conversationId, ...(afterDate ? { createdAt: { gt: afterDate } } : {}) },
    orderBy: { createdAt: afterDate ? 'asc' : 'desc' },
    take: 100,
    include: messageInclude,
  });
  return (afterDate ? rows : rows.reverse()).map(toDTO);
}

async function authorizeSend(user: SessionUser, conv: ConversationFull, senderDepartmentId?: string) {
  if (senderDepartmentId) {
    if (!conv.participants.some((p) => p.departmentId === senderDepartmentId)) {
      throw new ForbiddenError('That department is not part of this conversation');
    }
    if (!(await canSpeakFor(user, senderDepartmentId))) {
      throw new ForbiddenError('You are not authorised to send messages on behalf of this department');
    }
  } else if (!conv.participants.some((p) => p.employeeId === user.id)) {
    throw new ForbiddenError('Choose a department to send as');
  }
  const inactive = conv.participants.find((p) => p.employee?.status === 'INACTIVE' && p.employeeId !== user.id);
  if (inactive) throw new ConflictError(`${inactive.employee?.fullName} has been deactivated and can no longer receive messages`);
}

async function persistMessage(user: SessionUser, conv: ConversationFull, content: string, uploads: PreparedUpload[], senderDepartmentId?: string) {
  const stored: string[] = [];
  try {
    const attachments: Prisma.AttachmentUncheckedCreateWithoutMessageInput[] = [];
    for (const u of uploads) {
      const key = randomUUID();
      await storage.save(key, u.buffer);
      stored.push(key);
      attachments.push({ fileName: u.fileName, mimeType: u.mimeType, size: u.size, storageKey: key, uploadedById: user.id, conversationId: conv.id });
    }
    return await db.$transaction(async (tx) => {
      const message = await tx.message.create({
        data: { conversationId: conv.id, senderId: user.id, senderDepartmentId: senderDepartmentId ?? null, content, attachments: { create: attachments } },
        include: messageInclude,
      });
      await tx.conversation.update({ where: { id: conv.id }, data: { lastMessageAt: message.createdAt } });
      return message;
    });
  } catch (e) {
    // Do not leave orphaned files behind if the database write failed.
    await Promise.all(stored.map((k) => storage.remove(k).catch(() => undefined)));
    throw e;
  }
}

function validateInput(content: string, files: File[]) {
  const text = messageContentSchema.parse(content);
  if (!text && files.length === 0) throw new ValidationError('Write a message or attach a file');
  return text;
}

export async function sendMessage(user: SessionUser, conversationId: string, input: { content: string; senderDepartmentId?: string; files: File[] }) {
  const conv = await loadAccessible(user, conversationId);
  const content = validateInput(input.content, input.files);
  await authorizeSend(user, conv, input.senderDepartmentId);
  const uploads = await prepareUploads(input.files);
  return toDTO(await persistMessage(user, conv, content, uploads, input.senderDepartmentId));
}

const partyKey = (p: Party) => `${p.type === 'EMPLOYEE' ? 'E' : 'D'}:${p.id}`;

/**
 * One reusable path for all four communication types. The sender and recipient are
 * both "parties"; a conversation is identified by its sorted party keys, so replies
 * from either side land in the same thread.
 */
export async function startConversation(
  user: SessionUser,
  input: { to: Party; fromDepartmentId?: string; content: string; files: File[] },
) {
  const content = validateInput(input.content, input.files);
  const uploads = await prepareUploads(input.files);

  const from: Party = input.fromDepartmentId ? { type: 'DEPARTMENT', id: input.fromDepartmentId } : { type: 'EMPLOYEE', id: user.id };
  if (from.type === 'DEPARTMENT' && !(await canSpeakFor(user, from.id))) {
    throw new ForbiddenError('You are not authorised to send messages on behalf of this department');
  }
  if (from.type === input.to.type && from.id === input.to.id) throw new ValidationError('You cannot message yourself');

  if (input.to.type === 'EMPLOYEE') {
    const target = await db.employee.findUnique({ where: { id: input.to.id }, select: { status: true } });
    if (!target) throw new ValidationError('The selected recipient does not exist');
    if (target.status === 'INACTIVE') throw new ValidationError('That employee has been deactivated');
  } else if (!(await db.department.findUnique({ where: { id: input.to.id }, select: { id: true } }))) {
    throw new ValidationError('The selected department does not exist');
  }

  const kind = from.type === 'EMPLOYEE' && input.to.type === 'EMPLOYEE' ? 'PRIVATE' : 'DEPARTMENTAL';
  const key = [partyKey(from), partyKey(input.to)].sort().join('|');

  let conv = await db.conversation.findUnique({ where: { key }, include: conversationInclude });
  if (!conv) {
    try {
      conv = await db.conversation.create({
        data: {
          kind,
          key,
          participants: {
            create: [from, input.to].map((p) => ({
              type: p.type,
              ...(p.type === 'EMPLOYEE' ? { employeeId: p.id } : { departmentId: p.id }),
            })),
          },
        },
        include: conversationInclude,
      });
      await audit(user.id, 'conversation.started', 'Conversation', conv.id, { kind });
    } catch (e) {
      // Lost a creation race: the unique key guarantees exactly one winner.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        conv = await db.conversation.findUnique({ where: { key }, include: conversationInclude });
      } else throw e;
    }
  }
  if (!conv) throw new NotFoundError('Conversation could not be created');

  await authorizeSend(user, conv, input.fromDepartmentId);
  await persistMessage(user, conv, content, uploads, input.fromDepartmentId);
  return { id: conv.id };
}

/** Recipient pickers. Capped; swap for server-side typeahead search at scale. */
export async function getRecipientDirectory(user: SessionUser) {
  const [employees, departments, speakable] = await Promise.all([
    db.employee.findMany({
      where: { status: { not: 'INACTIVE' }, id: { not: user.id } },
      select: { id: true, fullName: true, position: true },
      orderBy: { fullName: 'asc' },
      take: 500,
    }),
    db.department.findMany({ select: { id: true, name: true, ancestorIds: true } }),
    speakableDepartmentIds(user),
  ]);
  const names = new Map(departments.map((d) => [d.id, d.name]));
  const labelled = departments
    .map((d) => ({ id: d.id, label: [...d.ancestorIds.map((a) => names.get(a) ?? '?'), d.name].join(' / ') }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return {
    employees,
    departments: labelled,
    speakable: speakable === 'ALL' ? labelled : labelled.filter((d) => speakable.includes(d.id)),
  };
}

/** Authorisation for downloads: attachment access == access to its conversation. */
export async function getAttachmentForUser(user: SessionUser, attachmentId: string) {
  const att = await db.attachment.findUnique({
    where: { id: attachmentId },
    include: { conversation: { include: conversationInclude } },
  });
  if (!att || !canAccessConversation(user, att.conversation, await visibleDepartmentIds(user))) {
    throw new NotFoundError('Attachment not found');
  }
  return { storageKey: att.storageKey, fileName: att.fileName, mimeType: att.mimeType, size: att.size };
}
