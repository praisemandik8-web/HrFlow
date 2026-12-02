import { z } from 'zod';
import { blank, objectId } from '@/lib/validation';

const name = z.string().trim().min(2, 'Enter a department name').max(100);
const description = blank(z.string().trim().max(500));

export const departmentCreateSchema = z.object({
  name,
  description,
  parentId: blank(objectId),
  headId: blank(objectId),
});
export const departmentUpdateSchema = z.object({ id: objectId, name, description });
export const departmentMoveSchema = z.object({ id: objectId, parentId: blank(objectId) });
export const departmentHeadSchema = z.object({ id: objectId, headId: blank(objectId) });
export const departmentAssignSchema = z.object({ id: objectId, employeeId: objectId });

export type DepartmentCreateInput = z.infer<typeof departmentCreateSchema>;
