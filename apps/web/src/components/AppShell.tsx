'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { UserDto } from '@research-intelligence/shared';
import { apiClient, getStoredToken, setStoredToken } from '@/lib/api';

const NAV_ITEMS = [
  { href: '/chat', label: 'Chat' },
  { href: '/knowledge-base', label: 'Knowledge Base' },
  { href: '/evaluation', label: 'Evaluation' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<UserDto | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  const isAuthPage = pathname === '/login' || pathname === '/register';

  useEffect(() => {
    let cancelled = false;
    const token = getStoredToken();

    if (!token) {
      if (!cancelled) {
        setUser(null);
        setCheckingAuth(false);
        if (!isAuthPage) {
          router.replace('/login');
        }
      }
      return () => {
        cancelled = true;
      };
    }

    apiClient
      .me()
      .then((profile) => {
        if (!cancelled) {
          setUser(profile);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStoredToken(null);
          setUser(null);
          if (!isAuthPage) {
            router.replace('/login');
          }
        }
      })
      .finally(() => {
        if (!cancelled) {
          setCheckingAuth(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthPage, pathname, router]);

  function handleSignOut() {
    setStoredToken(null);
    setUser(null);
    router.push('/login');
  }

  if (isAuthPage) {
    return <main className="min-h-screen flex items-center justify-center p-6">{children}</main>;
  }

  if (checkingAuth || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-600">
        Loading workspace...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-8">
            <Link href="/chat" className="font-semibold text-slate-900 tracking-tight">
              Research Intelligence
            </Link>
            <nav className="flex items-center gap-1">
              {NAV_ITEMS.map((item) => {
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <span className="text-slate-600">{user.email}</span>
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-md border border-slate-300 px-3 py-1 text-slate-700 hover:bg-slate-100"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="flex-1 mx-auto w-full max-w-6xl p-6">{children}</main>
    </div>
  );
}
