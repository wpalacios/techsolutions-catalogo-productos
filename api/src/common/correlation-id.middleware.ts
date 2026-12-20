import { randomUUID } from 'node:crypto';
import { NextFunction, Response } from 'express';
import { AppRequest } from './auth-user';

/**
 * Asigna un identificador a cada petición y lo devuelve en el header X-Correlation-Id.
 * Los errores incluyen el mismo identificador: soporte lo busca en los logs del servidor para ver el detalle técnico.
 */
export function correlationId(req: AppRequest, res: Response, next: NextFunction): void {
  const incoming = req.headers['x-correlation-id'];
  const id = typeof incoming === 'string' && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  req.id = id;
  res.setHeader('X-Correlation-Id', id);
  next();
}
