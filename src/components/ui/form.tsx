'use client';

import { createContext, useContext, useEffect, useRef } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import type { FormState } from '@/lib/action';

const FormCtx = createContext<FormState>({});
type Action = (prev: FormState, fd: FormData) => Promise<FormState>;

/** Binds a server action to a form: pending state, field errors, success/error banners. */
export function Form({ action, children, className, resetOnSuccess }: { action: Action; children: React.ReactNode; className?: string; resetOnSuccess?: boolean }) {
  const [state, formAction] = useFormState(action, {} as FormState);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <FormCtx.Provider value={state}>
      <form ref={ref} action={formAction} className={className ?? 'space-y-4'}>
        {state.error && <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">{state.error}</p>}
        {state.ok && state.message && <p role="status" className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">{state.message}</p>}
        {children}
      </form>
    </FormCtx.Provider>
  );
}

export function SubmitButton({ children, variant = 'primary', className = '' }: { children: React.ReactNode; variant?: 'primary' | 'secondary' | 'danger'; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={`btn-${variant} ${className}`}>
      {pending ? 'Working…' : children}
    </button>
  );
}

type Option = { value: string; label: string };
type FieldProps = {
  name: string;
  label: string;
  type?: string;
  options?: Option[];
  placeholder?: string;
  defaultValue?: string | number;
  required?: boolean;
  rows?: number;
  hint?: string;
  autoComplete?: string;
};

export function Field({ name, label, type = 'text', options, placeholder, defaultValue, required, rows, hint, autoComplete }: FieldProps) {
  const errors = useContext(FormCtx).fieldErrors?.[name];
  const id = `field-${name}`;
  const common = {
    id,
    name,
    required,
    defaultValue,
    className: 'input',
    'aria-invalid': errors ? true : undefined,
    'aria-describedby': errors ? `${id}-error` : hint ? `${id}-hint` : undefined,
  } as const;
  return (
    <div>
      <label htmlFor={id} className="label">{label}{required && <span aria-hidden> *</span>}</label>
      {options ? (
        <select {...common}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : rows ? (
        <textarea {...common} rows={rows} placeholder={placeholder} />
      ) : (
        <input {...common} type={type} placeholder={placeholder} autoComplete={autoComplete} />
      )}
      {hint && !errors && <p id={`${id}-hint`} className="muted mt-1">{hint}</p>}
      {errors && <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-red-700 dark:text-red-400">{errors[0]}</p>}
    </div>
  );
}
