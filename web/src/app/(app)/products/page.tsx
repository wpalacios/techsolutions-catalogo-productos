'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { ErrorBanner } from '@/components/ErrorBanner';
import { api, ApiError, Product } from '@/lib/api';
import { useMe } from '@/lib/session';

const NOTICES: Record<string, string> = {
  created: 'Producto creado correctamente.',
  updated: 'Producto actualizado correctamente.',
};

function ProductsList() {
  const me = useMe();
  const isAdmin = me.role === 'admin';
  const saved = useSearchParams().get('saved') ?? '';
  const notice = Object.hasOwn(NOTICES, saved) ? NOTICES[saved] : undefined;

  const [products, setProducts] = useState<Product[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [search, setSearch] = useState('');
  const [toDelete, setToDelete] = useState<Product | null>(null);
  const [message, setMessage] = useState<string | null>(notice ?? null);

  useEffect(() => {
    api<Product[]>('/products').then(setProducts).catch(setError);
  }, []);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!products || !q) return products ?? [];
    return products.filter((p) => p.upcCode.includes(q) || (p.upcDescription ?? '').toLowerCase().includes(q));
  }, [products, search]);

  async function confirmDelete() {
    if (!toDelete) return;
    try {
      await api(`/products/${toDelete.id}`, { method: 'DELETE' });
      setProducts((current) => current?.filter((p) => p.id !== toDelete.id) ?? null);
      setMessage(`Producto ${toDelete.upcCode} eliminado.`);
      setError(null);
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setToDelete(null);
    }
  }

  return (
    <>
      <div className="toolbar">
        <h1>Productos {products && <small className="muted">({visible.length})</small>}</h1>
        <input type="search" placeholder="Buscar por UPC o descripción" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar productos" />
        {isAdmin && (
          <Link className="button" href="/products/new">
            Nuevo producto
          </Link>
        )}
      </div>

      {message && (
        <p className="success" role="status">
          {message}
        </p>
      )}
      {error && <ErrorBanner error={error} />}

      {!products && !error && <p className="muted">Cargando productos…</p>}
      {products && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Descripción</th>
                <th>UPC</th>
                <th>Categoría</th>
                <th>SubCategoría</th>
                <th>Fecha de alta</th>
                <th>Última modificación</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.id}>
                  <td>{p.upcDescription ?? <span className="muted">—</span>}</td>
                  <td className="mono">{p.upcCode}</td>
                  <td>{p.categoryCode}</td>
                  <td>{p.subCategoryCode}</td>
                  <td className="mono">{p.dateAdded}</td>
                  <td className="mono">{p.updatedDate}</td>
                  <td className="actions">
                    <Link href={`/products/${p.id}`}>Ver</Link>
                    {isAdmin && <Link href={`/products/${p.id}/edit`}>Editar</Link>}
                    {isAdmin && (
                      <button className="link danger" onClick={() => setToDelete(p)}>
                        Eliminar
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={7} className="muted center">
                    No hay productos para mostrar.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {toDelete && (
        <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="del-title">
          <div className="card">
            <h2 id="del-title">Eliminar producto</h2>
            <p>
              ¿Seguro que quieres eliminar <strong>{toDelete.upcDescription ?? toDelete.upcCode}</strong> (UPC {toDelete.upcCode})? Esta acción no se puede deshacer.
            </p>
            <div className="row end">
              <button className="secondary" onClick={() => setToDelete(null)}>
                Cancelar
              </button>
              <button className="danger-solid" onClick={confirmDelete}>
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<p className="muted">Cargando…</p>}>
      <ProductsList />
    </Suspense>
  );
}
