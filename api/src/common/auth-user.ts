import { Role } from '@prisma/client';
import { Request } from 'express';

export interface AuthUser {
  id: number;
  email: string;
  role: Role;
}

/** Request de Express con los datos que añaden nuestros middlewares y guards. */
export interface AppRequest extends Request {
  user?: AuthUser;
  id?: string;
}
