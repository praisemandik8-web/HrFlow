import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/current-user';
import { registerAction } from '@/modules/auth/actions';
import { Field, Form, SubmitButton } from '@/components/ui/form';

export const metadata = { title: 'Create account' };

export default async function RegisterPage() {
  if (await getCurrentUser()) redirect('/dashboard');
  return (
    <>
      <h1 className="mb-4">Create your account</h1>
      <Form action={registerAction}>
        <Field name="fullName" label="Full name" required autoComplete="name" />
        <Field name="email" label="Work email" type="email" required autoComplete="email" />
        <Field name="position" label="Position" placeholder="e.g. Recruiter" />
        <Field name="password" label="Password" type="password" required autoComplete="new-password" hint="At least 8 characters, with a letter and a number." />
        <Field name="confirmPassword" label="Confirm password" type="password" required autoComplete="new-password" />
        <SubmitButton className="w-full">Create account</SubmitButton>
      </Form>
      <p className="muted mt-4">Already registered? <Link href="/login" className="link">Sign in</Link></p>
    </>
  );
}
