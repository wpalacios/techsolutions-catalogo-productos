export const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:3001';
export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000';
export const EXPECTED_PRODUCTS = Number(process.env.E2E_EXPECTED_PRODUCTS ?? 109);

export const USERS = {
  admin: { email: 'admin@prueba.local', password: process.env.E2E_ADMIN_PASSWORD ?? 'Admin123!' },
  manager: { email: 'manager@prueba.local', password: process.env.E2E_MANAGER_PASSWORD ?? 'Manager123!' },
} as const;

export type RoleName = keyof typeof USERS;
export const AUTH_DIR = '.auth';
export const statePath = (role: RoleName) => `${AUTH_DIR}/${role}.json`;
