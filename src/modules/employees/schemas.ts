import { z } from 'zod';
import { EmploymentStatus, Role } from '@prisma/client';
import { blank, objectId, passwordSchema } from '@/lib/validation';

const base = {
  fullName: z.string().trim().min(2, 'Enter the full name').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  phone: blank(z.string().trim().regex(/^\+?[0-9\s-]{7,20}$/, 'Enter a valid phone number')),
  position: z.string().trim().min(2, 'Enter a position').max(100),
  departmentId: blank(objectId),
  role: z.nativeEnum(Role).default('EMPLOYEE'),
  status: z.enum(['ACTIVE', 'ON_LEAVE']).default('ACTIVE'),
  dateJoined: blank(z.coerce.date()),
  profileImage: blank(z.string().trim().max(500).regex(/^https:\/\//, 'Use an https:// image URL')),
};

export const employeeCreateSchema = z.object({ ...base, password: passwordSchema });
export const employeeUpdateSchema = z.object({ id: objectId, ...base });
export const employeeIdSchema = z.object({ id: objectId });

export const employeeFilterSchema = z.object({
  q: blank(z.string().trim().max(100)),
  department: blank(objectId),
  status: blank(z.nativeEnum(EmploymentStatus)),
  page: blank(z.coerce.number().int().min(1).max(10_000)),
});

export type EmployeeCreateInput = z.infer<typeof employeeCreateSchema>;
export type EmployeeUpdateInput = z.infer<typeof employeeUpdateSchema>;
export type EmployeeFilters = z.infer<typeof employeeFilterSchema>;
