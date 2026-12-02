export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6">
      <p className="mb-6 text-2xl font-semibold tracking-tight">HRFlow</p>
      <div className="card p-6">{children}</div>
    </main>
  );
}
