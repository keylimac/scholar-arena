import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'Scholar Arena | Team Starter', description: 'Academic planning project starter' };
export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
