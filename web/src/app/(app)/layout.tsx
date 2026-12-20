'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, Me } from '@/lib/api';
import { MeContext } from '@/lib/session';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    api<Me>('/auth/me')
      .then(setMe)
      .catch(() => router.replace('/login'));
  }, [router]);

  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/login');
    }
  }

  if (!me) return <p className="muted center">Cargando…</p>;

  return (
    <MeContext.Provider value={me}>
      <header className="topbar">
        <strong>Catálogo de Productos UPC</strong>
        <span className="spacer" />
        <span className="muted">{me.email}</span>
        <span className={`badge ${me.role}`}>{me.role}</span>
        <button className="secondary" onClick={logout}>
          Cerrar sesión
        </button>
      </header>
      <main className="container">{children}</main>
    </MeContext.Provider>
  );
}
