'use client';

import { ProductForm } from '@/components/ProductForm';
import { useMe } from '@/lib/session';

export default function NewProductPage() {
  const me = useMe();
  // Solo oculta la pantalla: la API rechaza con 403 a cualquier manager que intente crear.
  if (me.role !== 'admin') return <p className="error">No tienes permisos para crear productos.</p>;
  return (
    <>
      <h1>Nuevo producto</h1>
      <ProductForm />
    </>
  );
}
