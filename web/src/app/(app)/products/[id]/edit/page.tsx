'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ErrorBanner } from '@/components/ErrorBanner';
import { ProductForm } from '@/components/ProductForm';
import { api, ApiError, Product } from '@/lib/api';
import { useMe } from '@/lib/session';

export default function EditProductPage() {
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    api<Product>(`/products/${encodeURIComponent(id)}`).then(setProduct).catch(setError);
  }, [id]);

  if (me.role !== 'admin') return <p className="error">No tienes permisos para editar productos.</p>;
  return (
    <>
      <h1>Editar producto</h1>
      {error && <ErrorBanner error={error} />}
      {!product && !error && <p className="muted">Cargando…</p>}
      {product && <ProductForm product={product} />}
    </>
  );
}
