/* Development seed. WARNING: wipes all collections. */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const db = new PrismaClient();
const PASSWORD = 'Password123!';

async function dept(name: string, parent?: { id: string; ancestorIds: string[] }, description?: string) {
  return db.department.create({
    data: { name, description, parentId: parent?.id, ancestorIds: parent ? [...parent.ancestorIds, parent.id] : [] },
  });
}

function dayKey(offset: number) {
  const d = new Date(Date.now() - offset * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: process.env.APP_TIMEZONE || 'Africa/Lagos' }).format(d);
}

async function main() {
  for (const m of ['attachment', 'message', 'conversationParticipant', 'conversation', 'leaveRequest', 'attendance', 'auditLog'] as const) {
    await (db[m] as unknown as { deleteMany: () => Promise<unknown> }).deleteMany();
  }
  await db.department.updateMany({ data: { headId: null } });
  await db.employee.deleteMany();
  await db.department.deleteMany();

  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  const org = await dept('Organization', undefined, 'The whole company');
  const hr = await dept('Human Resources', org);
  const recruitment = await dept('Recruitment', hr);
  await dept('Training & Development', hr);
  await dept('Employee Welfare', hr);
  const ops = await dept('Operations', org);
  await dept('Field Operations', ops);
  await dept('Maintenance', ops);
  const fin = await dept('Finance', org);
  await dept('Accounts', fin);
  await dept('Audit', fin);

  const mk = (fullName: string, email: string, position: string, role: 'ADMIN' | 'HR_MANAGER' | 'EMPLOYEE', departmentId: string) =>
    db.employee.create({ data: { fullName, email, position, role, departmentId, passwordHash, phone: '+2348012345678' } });

  const admin = await mk('Ada Admin', 'admin@hrflow.test', 'Chief Executive', 'ADMIN', org.id);
  const hrHead = await mk('Hannah Reed', 'hr@hrflow.test', 'HR Manager', 'HR_MANAGER', hr.id);
  const recHead = await mk('Rita Okafor', 'rita@hrflow.test', 'Recruitment Lead', 'EMPLOYEE', recruitment.id);
  const alice = await mk('Alice Johnson', 'alice@hrflow.test', 'Recruiter', 'EMPLOYEE', recruitment.id);
  const bob = await mk('Bob Smith', 'bob@hrflow.test', 'Recruiter', 'EMPLOYEE', recruitment.id);
  const opsHead = await mk('Oscar Bello', 'oscar@hrflow.test', 'Operations Head', 'EMPLOYEE', ops.id);
  const carol = await mk('Carol Eze', 'carol@hrflow.test', 'Accountant', 'EMPLOYEE', fin.id);

  await db.department.update({ where: { id: org.id }, data: { headId: admin.id } });
  await db.department.update({ where: { id: hr.id }, data: { headId: hrHead.id } });
  await db.department.update({ where: { id: recruitment.id }, data: { headId: recHead.id } });
  await db.department.update({ where: { id: ops.id }, data: { headId: opsHead.id } });

  // Attendance: last 6 working days plus today for a few people.
  for (const e of [hrHead, recHead, alice, bob, opsHead]) {
    for (let i = 5; i >= 0; i--) {
      const date = dayKey(i);
      if (i === 0 && e.id === bob.id) continue; // Bob is absent today
      const clockIn = new Date(Date.now() - i * 86_400_000 - 8 * 3_600_000);
      await db.attendance.create({ data: { employeeId: e.id, date, clockIn, clockOut: i === 0 && e.id === alice.id ? null : new Date(clockIn.getTime() + 8 * 3_600_000) } });
    }
  }

  const day = (n: number) => new Date(`${dayKey(-n)}T00:00:00.000Z`);
  await db.leaveRequest.create({ data: { requesterId: alice.id, type: 'ANNUAL', startDate: day(7), endDate: day(11), reason: 'Family vacation' } });
  await db.leaveRequest.create({ data: { requesterId: carol.id, type: 'SICK', startDate: day(2), endDate: day(3), reason: 'Medical appointment' } });
  await db.leaveRequest.create({ data: { requesterId: bob.id, type: 'CASUAL', startDate: day(14), endDate: day(14), reason: 'Personal errand', status: 'APPROVED', reviewerId: hrHead.id, reviewedAt: new Date() } });

  // Private thread: Alice <-> Bob (HR and Admin must NOT be able to read it).
  const priv = await db.conversation.create({
    data: {
      kind: 'PRIVATE',
      key: ['E:' + alice.id, 'E:' + bob.id].sort().join('|'),
      participants: { create: [{ type: 'EMPLOYEE', employeeId: alice.id }, { type: 'EMPLOYEE', employeeId: bob.id }] },
    },
  });
  await db.message.create({ data: { conversationId: priv.id, senderId: alice.id, content: 'Hey Bob, can you cover my interview slot on Thursday?' } });

  // Departmental thread: Recruitment -> Operations (visible to Recruitment/HR/Org heads and Operations).
  const dd = await db.conversation.create({
    data: {
      kind: 'DEPARTMENTAL',
      key: ['D:' + recruitment.id, 'D:' + ops.id].sort().join('|'),
      participants: { create: [{ type: 'DEPARTMENT', departmentId: recruitment.id }, { type: 'DEPARTMENT', departmentId: ops.id }] },
    },
  });
  await db.message.create({ data: { conversationId: dd.id, senderId: recHead.id, senderDepartmentId: recruitment.id, content: 'We need 3 field technicians onboarded by next month. Please confirm headcount.' } });

  console.log('Seeded. All accounts use password:', PASSWORD);
  console.log('admin@hrflow.test (Admin), hr@hrflow.test (HR), rita@, alice@, bob@, oscar@, carol@ (@hrflow.test)');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());
