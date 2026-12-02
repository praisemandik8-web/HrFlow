import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'HRFlow', template: '%s · HRFlow' },
  description: 'HR and internal communication platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
