import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { AppError } from './errors';

export type FormState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

/** Convert any thrown value into a safe, user-presentable state. Never leaks internals. */
export function toErrorState(e: unknown): FormState {
  // Next.js implements redirect() by throwing; it must propagate.
  if (e && typeof e === 'object' && 'digest' in e && String((e as { digest: unknown }).digest).startsWith('NEXT_')) {
    throw e;
  }
  if (e instanceof ZodError) {
    return { ok: false, error: 'Please correct the highlighted fields.', fieldErrors: e.flatten().fieldErrors };
  }
  if (e instanceof AppError) return { ok: false, error: e.message };
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    console.error('[db]', e.code, e.message);
    return {
      ok: false,
      error: e.code === 'P2002' ? 'A record with these details already exists.' : 'A database error occurred. Please try again.',
    };
  }
  console.error('[unexpected]', e);
  return { ok: false, error: 'Something went wrong. Please try again.' };
}

/** Wraps a server-action body into a (prevState, formData) => FormState function. */
export function formAction(handler: (fd: FormData) => Promise<string | void>) {
  return async (_prev: FormState, fd: FormData): Promise<FormState> => {
    try {
      const message = await handler(fd);
      return { ok: true, message: message || 'Saved' };
    } catch (e) {
      return toErrorState(e);
    }
  };
}

export const refreshApp = (): void => revalidatePath('/', 'layout');
