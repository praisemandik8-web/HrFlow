'use client';

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-md p-10 text-center" role="alert">
      <h1>Something went wrong</h1>
      <p className="muted mt-2">The page could not be loaded. Try again, and contact support if it keeps happening.</p>
      <button onClick={reset} className="btn-primary mt-4">Try again</button>
    </main>
  );
}
