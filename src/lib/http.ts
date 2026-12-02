import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { AppError } from './errors';

/** Consistent JSON error envelope for route handlers. */
export function apiError(e: unknown): NextResponse {
  if (e instanceof AppError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
  if (e instanceof ZodError) {
    return NextResponse.json({ error: e.issues[0]?.message ?? 'Invalid request', code: 'VALIDATION' }, { status: 422 });
  }
  console.error('[api]', e);
  return NextResponse.json({ error: 'Internal server error', code: 'INTERNAL' }, { status: 500 });
}
