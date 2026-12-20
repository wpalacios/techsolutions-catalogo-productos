'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { api, ApiError, Category, jsonBody, Product, ProductInput, SubCategory } from '@/lib/api';
import { ErrorBanner } from './ErrorBanner';

type Errors = Partial<Record<keyof ProductInput, string>>;

const EMPTY: ProductInput = { upcCode: '', upcDescription: '', categoryCode: '', subCategoryCode: '' };

/** Reglas idénticas a las de la API (la API vuelve a validar: el Front solo adelanta el aviso). */
function validate(values: ProductInput): Errors {
  const errors: Errors = {};
  if (!values.upcCode.trim()) errors.upcCode = 'El UpcCode es obligatorio';
  else if (!/^\d{12}$/.test(values.upcCode.trim())) errors.upcCode = 'El UpcCode debe tener exactamente 12 dígitos numéricos';
  if (!values.categoryCode) errors.categoryCode = 'Selecciona una categoría';
  if (!values.subCategoryCode) errors.subCategoryCode = 'Selecciona una subcategoría';
  return errors;
}

export function ProductForm({ product }: { product?: Product }) {
  const router = useRouter();
  const [values, setValues] = useState<ProductInput>(
    product
      ? { upcCode: product.upcCode, upcDescription: product.upcDescription ?? '', categoryCode: product.categoryCode, subCategoryCode: product.subCategoryCode }
      : EMPTY,
  );
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState<ApiError | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subCategories, setSubCategories] = useState<SubCategory[]>([]);
  const [busy, setBusy] = useState(false);
  const upcCheck = useRef(0);

  useEffect(() => {
    api<Category[]>('/categories').then(setCategories).catch(setServerError);
  }, []);

  // HU-E3: las subcategorías dependen de la categoría elegida.
  useEffect(() => {
    if (!values.categoryCode) {
      setSubCategories([]);
      return;
    }
    let cancelled = false;
    api<SubCategory[]>(`/categories/${encodeURIComponent(values.categoryCode)}/subcategories`)
      .then((list) => !cancelled && setSubCategories(list))
      .catch((e) => !cancelled && setServerError(e));
    return () => {
      cancelled = true;
    };
  }, [values.categoryCode]);

  // Aviso temprano de UPC duplicado (con espera de 400 ms al teclear). La API sigue siendo la garantía final.
  useEffect(() => {
    const upc = values.upcCode.trim();
    if (!/^\d{12}$/.test(upc)) return;
    const ticket = ++upcCheck.current;
    const timer = setTimeout(() => {
      const exclude = product ? `&excludeId=${product.id}` : '';
      api<{ exists: boolean }>(`/products/exists?upcCode=${upc}${exclude}`)
        .then(({ exists }) => {
          if (ticket === upcCheck.current && exists) setErrors((e) => ({ ...e, upcCode: 'Este UPC ya existe en el catálogo' }));
        })
        .catch(() => undefined);
    }, 400);
    return () => clearTimeout(timer);
  }, [values.upcCode, product]);

  function set<K extends keyof ProductInput>(key: K, value: ProductInput[K]) {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  function onCategoryChange(code: string) {
    // Al cambiar la categoría se limpia la subcategoría anterior.
    setValues((v) => ({ ...v, categoryCode: code, subCategoryCode: '' }));
    setErrors((e) => ({ ...e, categoryCode: undefined, subCategoryCode: undefined }));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setServerError(null);
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    const body: ProductInput = { ...values, upcCode: values.upcCode.trim(), upcDescription: values.upcDescription.trim() };
    try {
      await api(product ? `/products/${product.id}` : '/products', { method: product ? 'PATCH' : 'POST', body: jsonBody(body) });
      router.push(`/products?saved=${product ? 'updated' : 'created'}`);
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 409) setErrors({ upcCode: err.message });
      else setServerError(err);
      setBusy(false);
    }
  }

  return (
    <form className="card form" onSubmit={onSubmit} noValidate>
      {serverError && <ErrorBanner error={serverError} />}

      <label htmlFor="upcCode">UPC (12 dígitos) *</label>
      <input id="upcCode" inputMode="numeric" maxLength={12} value={values.upcCode} onChange={(e) => set('upcCode', e.target.value)} aria-invalid={!!errors.upcCode} />
      {errors.upcCode && <small className="field-error">{errors.upcCode}</small>}

      <label htmlFor="upcDescription">Descripción</label>
      <input id="upcDescription" maxLength={255} value={values.upcDescription} onChange={(e) => set('upcDescription', e.target.value)} />

      <label htmlFor="categoryCode">Categoría *</label>
      <select id="categoryCode" value={values.categoryCode} onChange={(e) => onCategoryChange(e.target.value)} aria-invalid={!!errors.categoryCode}>
        <option value="">Selecciona…</option>
        {categories.map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </select>
      {errors.categoryCode && <small className="field-error">{errors.categoryCode}</small>}

      <label htmlFor="subCategoryCode">SubCategoría *</label>
      <select id="subCategoryCode" value={values.subCategoryCode} onChange={(e) => set('subCategoryCode', e.target.value)} disabled={!values.categoryCode} aria-invalid={!!errors.subCategoryCode}>
        <option value="">Selecciona…</option>
        {subCategories.map((s) => (
          <option key={s.code} value={s.code}>
            {s.code}
          </option>
        ))}
      </select>
      {errors.subCategoryCode && <small className="field-error">{errors.subCategoryCode}</small>}

      <div className="row end">
        <Link className="button secondary" href="/products">
          Cancelar
        </Link>
        <button type="submit" disabled={busy}>
          {busy ? 'Guardando…' : product ? 'Guardar cambios' : 'Crear producto'}
        </button>
      </div>
    </form>
  );
}
