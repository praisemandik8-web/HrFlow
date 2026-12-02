import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { ConflictError, RateLimitError, ValidationError } from '@/lib/errors';
import { clear, hit } from '@/lib/rate-limit';
import { audit } from '@/modules/audit/service';
import type { LoginInput, RegisterInput } from './schemas';

const BCRYPT_ROUNDS = 12;
// Compared against when the email is unknown so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

export async function registerEmployee(input: RegisterInput) {
  if (await db.employee.findUnique({ where: { email: input.email }, select: { id: true } })) {
    throw new ConflictError('An account with this email already exists');
  }
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  // The first account bootstraps the organisation as ADMIN; everyone else self-registers as EMPLOYEE.
  const isFirst = (await db.employee.count()) === 0;
  const employee = await db.employee.create({
    data: {
      fullName: input.fullName,
      email: input.email,
      position: input.position ?? 'Employee',
      passwordHash,
      role: isFirst ? 'ADMIN' : 'EMPLOYEE',
    },
    select: { id: true },
  });
  await audit(employee.id, 'employee.registered', 'Employee', employee.id);
  return employee;
}

export async function authenticate(input: LoginInput) {
  const key = `login:${input.email}`;
  if (!hit(key, 8, 15 * 60_000)) throw new RateLimitError();

  const employee = await db.employee.findUnique({
    where: { email: input.email },
    select: { id: true, passwordHash: true, status: true },
  });
  const valid = await bcrypt.compare(input.password, employee?.passwordHash ?? DUMMY_HASH);
  if (!employee || !valid) throw new ValidationError('Invalid email or password');
  if (employee.status === 'INACTIVE') throw new ValidationError('This account has been deactivated. Contact HR.');

  clear(key);
  await audit(employee.id, 'auth.login', 'Employee', employee.id);
  return employee;
}
