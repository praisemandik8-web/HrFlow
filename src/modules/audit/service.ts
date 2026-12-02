import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { can } from '@/lib/permissions';
import type { SessionUser } from '@/lib/auth/current-user';

/** Audit writes must never break the business operation they describe. */
export async function audit(
  actorId: string | null,
  action: string,
  entityType: string,
  entityId?: string,
  metadata?: Prisma.InputJsonValue,
): Promise<void> {
  try {
    await db.auditLog.create({ data: { actorId, action, entityType, entityId, metadata } });
  } catch (e) {
    console.error('[audit] failed to write log', e);
  }
}

/** HR/Admin see organisation-wide activity; everyone else only their own. */
export async function recentActivity(actor: SessionUser, limit = 8) {
  return db.auditLog.findMany({
    where: can(actor, 'audit:view') ? {} : { actorId: actor.id },
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: { id: true, action: true, entityType: true, createdAt: true, actor: { select: { fullName: true } } },
  });
}
