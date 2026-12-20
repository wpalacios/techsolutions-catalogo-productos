'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ErrorBanner } from '@/components/ErrorBanner';
import { api, ApiError, Product } from '@/lib/api';
import { useMe } from '@/lib/session';

export default function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    api<Product>(`/products/${encodeURIComponent(id)}`).then(setProduct).catch(setError);
  }, [id]);

  const rows: [string, string | null][] = product
    ? [
        ['Descripción', product.upcDescription],
        ['UPC', product.upcCode],
        ['Categoría', product.categoryCode],
        ['SubCategoría', product.subCategoryCode],
        ['Fecha de alta', product.dateAdded],
        ['Dado de alta por', product.addedBy],
        ['Última modificación', product.updatedDate],
        ['Modificado por', product.modifiedBy],
      ]
    : [];

  return (
    <>
      <div className="toolbar">
        <h1>Detalle del producto</h1>
        <Link className="button secondary" href="/products">
          Volver al listado
        </Link>
        {product && me.role === 'admin' && (
          <Link className="button" href={`/products/${product.id}/edit`}>
            Editar
          </Link>
        )}
      </div>
      {error && <ErrorBanner error={error} />}
      {!product && !error && <p className="muted">Cargando…</p>}
      {product && (
        <dl className="card details">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className={label.startsWith('Fecha') || label.startsWith('Última') || label === 'UPC' ? 'mono' : undefined}>{value ?? '—'}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}
