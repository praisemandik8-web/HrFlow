import { db } from '@/lib/db';
import type { SessionUser } from '@/lib/auth/current-user';
import { dateKeyToDate, toDateKey } from '@/lib/format';
import { can } from '@/lib/permissions';
import { recentActivity } from '@/modules/audit/service';
import { getOrgToday, getTodayRecord, getTrend } from '@/modules/attendance/service';
import { listConversations } from '@/modules/messaging/service';

/** Role-aware: organisation statistics are only computed (not merely hidden) for roles that may see them. */
export async function getDashboard(user: SessionUser) {
  const isOrg = can(user, 'dashboard:org');
  const [activities, messages, today, myPending] = await Promise.all([
    recentActivity(user, 8),
    listConversations(user, 5),
    getTodayRecord(user.id),
    db.leaveRequest.count({ where: { requesterId: user.id, status: 'PENDING' } }),
  ]);

  const org = isOrg
    ? await (async () => {
        const [totalEmployees, totalDepartments, pendingLeave, attendance, trend, onLeaveToday] = await Promise.all([
          db.employee.count({ where: { status: { not: 'INACTIVE' } } }),
          db.department.count(),
          db.leaveRequest.count({ where: { status: 'PENDING' } }),
          getOrgToday(user),
          getTrend(user, 7),
          db.leaveRequest.count({
            where: { status: 'APPROVED', startDate: { lte: dateKeyToDate(toDateKey()) }, endDate: { gte: dateKeyToDate(toDateKey()) } },
          }),
        ]);
        return {
          totalEmployees,
          totalDepartments,
          pendingLeave,
          presentToday: attendance.present.length,
          notClockedOut: attendance.notClockedOut.length,
          absent: attendance.absentCount,
          onLeaveToday,
          trend,
        };
      })()
    : null;

  return { org, activities, messages, today, myPending };
}
