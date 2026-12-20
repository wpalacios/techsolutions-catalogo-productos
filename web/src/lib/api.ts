export type Role = 'admin' | 'manager';

export interface Me {
  email: string;
  role: Role;
}

export interface Product {
  id: number;
  upcCode: string;
  upcDescription: string | null;
  categoryCode: string;
  subCategoryCode: string;
  dateAdded: string;
  updatedDate: string;
  addedBy: string;
  modifiedBy: string;
}

export interface Category {
  code: string;
  name: string;
}

export interface SubCategory {
  code: string;
  categoryCode: string;
}

export interface ProductInput {
  upcCode: string;
  upcDescription: string;
  categoryCode: string;
  subCategoryCode: string;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public correlationId?: string,
    public messages: string[] = [],
  ) {
    super(message);
  }
}

/** Todas las llamadas van a /api/* (mismo origen). La sesión viaja en cookies httpOnly: el Front nunca ve el token. */
async function send(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'fetch'); // protección CSRF exigida por la API en métodos que modifican datos
  if (init.body) headers.set('Content-Type', 'application/json');
  return fetch(`/api${path}`, { ...init, headers, credentials: 'same-origin' });
}

let refreshing: Promise<boolean> | null = null;
function refreshSession(): Promise<boolean> {
  refreshing ??= send('/auth/refresh', { method: 'POST' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

async function toError(res: Response): Promise<ApiError> {
  try {
    const body = await res.json();
    const list: string[] = Array.isArray(body.message) ? body.message : [String(body.message ?? res.statusText)];
    return new ApiError(res.status, list.join('. '), body.correlationId, list);
  } catch {
    return new ApiError(res.status, res.statusText || 'Error inesperado');
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await send(path, init);
  // El access token dura 15 min: ante un 401 se renueva la sesión de forma transparente y se reintenta una vez.
  // /auth/me también renueva: al recargar con el access token vencido y el refresh vigente, la sesión continúa.
  const isCredentialCall = path === '/auth/login' || path === '/auth/refresh' || path === '/auth/logout';
  if (res.status === 401 && !isCredentialCall && (await refreshSession())) {
    res = await send(path, init);
  }
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const jsonBody = (data: unknown): RequestInit['body'] => JSON.stringify(data);
