const TZ = process.env.APP_TIMEZONE || 'Africa/Lagos';

/** Calendar day (YYYY-MM-DD) in the organisation's timezone. */
export const toDateKey = (d: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

export const dateKeyToDate = (key: string): Date => new Date(`${key}T00:00:00.000Z`);

export const daysAgoKey = (n: number): string => toDateKey(new Date(Date.now() - n * 86_400_000));

/** Date-only values (leave dates, stored as UTC midnight). */
export const fmtDay = (d: Date | string): string =>
  new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(d));

export const fmtDateTime = (d: Date | string): string =>
  new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ }).format(new Date(d));

export const fmtTime = (d: Date | string): string =>
  new Intl.DateTimeFormat('en-GB', { timeStyle: 'short', timeZone: TZ }).format(new Date(d));

export const humanize = (s: string): string =>
  s.replace(/[._]/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

export const formatBytes = (n: number): string =>
  n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
