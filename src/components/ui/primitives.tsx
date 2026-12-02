import Link from 'next/link';

const TONES: Record<string, string> = {
  ACTIVE: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  APPROVED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  PENDING: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  ON_LEAVE: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  REJECTED: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  INACTIVE: 'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
  CANCELLED: 'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
  ADMIN: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300',
  HR_MANAGER: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  EMPLOYEE: 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300',
};

export function Badge({ value }: { value: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${TONES[value] ?? TONES.EMPLOYEE}`}>
      {value.replace('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}
    </span>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1>{title}</h1>
        {description && <p className="muted mt-1">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ title, description, href, cta }: { title: string; description?: string; href?: string; cta?: string }) {
  return (
    <div className="rounded-lg border border-dashed border-stone-300 p-8 text-center dark:border-stone-700">
      <p className="font-medium">{title}</p>
      {description && <p className="muted mt-1">{description}</p>}
      {href && cta && <Link href={href} className="btn-primary mt-4">{cta}</Link>}
    </div>
  );
}

export function Avatar({ name, src }: { name: string; src?: string | null }) {
  const initials = name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  // eslint-disable-next-line @next/next/no-img-element
  if (src) return <img src={src} alt="" className="h-9 w-9 rounded-full object-cover" />;
  return <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-100 text-xs font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-300">{initials}</span>;
}

export function Stat({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="card">
      <p className="muted">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="muted mt-1">{hint}</p>}
    </div>
  );
}

export function Pagination({ page, pages, params, basePath }: { page: number; pages: number; params: Record<string, string | undefined>; basePath: string }) {
  if (pages <= 1) return null;
  const href = (p: number) => {
    const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1]));
    q.set('page', String(p));
    return `${basePath}?${q}`;
  };
  return (
    <nav aria-label="Pagination" className="mt-4 flex items-center justify-between">
      {page > 1 ? <Link className="btn-secondary" href={href(page - 1)}>Previous</Link> : <span />}
      <span className="muted">Page {page} of {pages}</span>
      {page < pages ? <Link className="btn-secondary" href={href(page + 1)}>Next</Link> : <span />}
    </nav>
  );
}
