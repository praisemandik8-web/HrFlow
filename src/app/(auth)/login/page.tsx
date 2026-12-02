import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/current-user';
import { loginAction } from '@/modules/auth/actions';
import { Field, Form, SubmitButton } from '@/components/ui/form';

export const metadata = { title: 'Sign in' };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect('/dashboard');
  return (
    <>
      <h1 className="mb-4">Sign in</h1>
      <Form action={loginAction}>
        <Field name="email" label="Email" type="email" required autoComplete="email" />
        <Field name="password" label="Password" type="password" required autoComplete="current-password" />
        <SubmitButton className="w-full">Sign in</SubmitButton>
      </Form>
      <p className="muted mt-4">New here? <Link href="/register" className="link">Create an account</Link></p>
    </>
  );
}
