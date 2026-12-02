import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md p-10 text-center">
      <h1>Page not found</h1>
      <p className="muted mt-2">The page you are looking for does not exist or you do not have access to it.</p>
      <Link href="/dashboard" className="btn-primary mt-4">Back to dashboard</Link>
    </main>
  );
}
