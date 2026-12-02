import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import type { SessionUser } from '@/lib/auth/current-user';
import { ConflictError, ValidationError } from '@/lib/errors';
import { assertCan } from '@/lib/permissions';
import { dateKeyToDate, daysAgoKey, toDateKey } from '@/lib/format';
import { audit } from '@/modules/audit/service';

/**
 * State machine per (employee, day):  none --clockIn--> IN --clockOut--> OUT
 * Anything else is rejected. The unique (employeeId, date) index enforces "one record per day" in the database.
 */
export async function clockIn(actor: SessionUser) {
  const now = new Date();
  try {
    await db.attendance.create({ data: { employeeId: actor.id, date: toDateKey(now), clockIn: now } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new ConflictError('You have already clocked in today');
    }
    throw e;
  }
  await audit(actor.id, 'attendance.clock_in', 'Attendance', undefined);
}

export async function clockOut(actor: SessionUser) {
  const now = new Date();
  const record = await db.attendance.findUnique({
    where: { employeeId_date: { employeeId: actor.id, date: toDateKey(now) } },
    select: { id: true, clockOut: true },
  });
  if (!record) throw new ConflictError('You have not clocked in today');
  if (record.clockOut) throw new ConflictError('You have already clocked out today');
  // Conditional update: a concurrent double-click cannot clock out twice.
  const { count } = await db.attendance.updateMany({ where: { id: record.id, clockOut: null }, data: { clockOut: now } });
  if (count === 0) throw new ConflictError('You have already clocked out today');
  await audit(actor.id, 'attendance.clock_out', 'Attendance', record.id);
}

export const getTodayRecord = (employeeId: string) =>
  db.attendance.findUnique({ where: { employeeId_date: { employeeId, date: toDateKey() } } });

export async function getHistory(employeeId: string, from?: string, to?: string) {
  if (from && to && from > to) throw new ValidationError('The start date must be before the end date');
  return db.attendance.findMany({
    where: { employeeId, ...(from || to ? { date: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}) },
    orderBy: { date: 'desc' },
    take: 100,
  });
}

export async function getOrgToday(actor: SessionUser) {
  assertCan(actor, 'attendance:viewAll');
  const today = toDateKey();
  const todayDate = dateKeyToDate(today);
  const [records, onLeaveRows, activeCount] = await Promise.all([
    db.attendance.findMany({
      where: { date: today },
      orderBy: { clockIn: 'asc' },
      select: { employeeId: true, clockIn: true, clockOut: true, employee: { select: { fullName: true, department: { select: { name: true } } } } },
    }),
    db.leaveRequest.findMany({
      where: { status: 'APPROVED', startDate: { lte: todayDate }, endDate: { gte: todayDate } },
      select: { requesterId: true },
    }),
    db.employee.count({ where: { status: { not: 'INACTIVE' } } }),
  ]);
  const presentIds = records.map((r) => r.employeeId);
  const onLeaveIds = Array.from(new Set(onLeaveRows.map((l) => l.requesterId)));
  const absent = await db.employee.findMany({
    where: { status: { not: 'INACTIVE' }, id: { notIn: [...presentIds, ...onLeaveIds] } },
    select: { id: true, fullName: true, department: { select: { name: true } } },
    orderBy: { fullName: 'asc' },
    take: 50,
  });
  return {
    activeCount,
    present: records,
    notClockedOut: records.filter((r) => !r.clockOut),
    onLeaveCount: onLeaveIds.length,
    absent,
    absentCount: Math.max(0, activeCount - presentIds.length - onLeaveIds.length),
  };
}

/** Headcount present per day for the last `days` days (oldest first). */
export async function getTrend(actor: SessionUser, days = 7) {
  assertCan(actor, 'attendance:viewAll');
  const keys = Array.from({ length: days }, (_, i) => daysAgoKey(days - 1 - i));
  const rows = await db.attendance.findMany({ where: { date: { gte: keys[0] } }, select: { date: true } });
  const counts = new Map<string, number>();
  rows.forEach((r) => counts.set(r.date, (counts.get(r.date) ?? 0) + 1));
  return keys.map((date) => ({ date, count: counts.get(date) ?? 0 }));
}
