import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';
import { STATUS_CODES } from 'node:http';
import { AppRequest } from './auth-user';

/**
 * Respuesta de error uniforme: { statusCode, error, message, correlationId }.
 * Nunca expone stack traces ni SQL; el detalle técnico completo queda en los logs del servidor,
 * identificado con el mismo correlationId para que soporte lo encuentre rápido.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errores');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<AppRequest>();
    const correlationId = req.id ?? 'sin-id';

    const { status, message } = this.translate(exception);

    if (status >= 500) {
      const detail = exception instanceof Error ? (exception.stack ?? exception.message) : String(exception);
      this.logger.error(`[${correlationId}] ${req.method} ${req.originalUrl} -> ${status}\n${detail}`);
    } else {
      this.logger.warn(`[${correlationId}] ${req.method} ${req.originalUrl} -> ${status}`);
    }

    res.status(status).json({ statusCode: status, error: STATUS_CODES[status] ?? 'Error', message, correlationId });
  }

  private translate(exception: unknown): { status: number; message: string | string[] } {
    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      const message =
        typeof body === 'string' ? body : ((body as { message?: string | string[] }).message ?? exception.message);
      return { status: exception.getStatus(), message };
    }

    // Errores del parser de peticiones (JSON malformado, cuerpo demasiado grande): son del cliente, no del servidor.
    const clientStatus = (exception as { status?: unknown; statusCode?: unknown } | null)?.status ?? (exception as { statusCode?: unknown } | null)?.statusCode;
    if (typeof clientStatus === 'number' && clientStatus >= 400 && clientStatus < 500) {
      const type = (exception as { type?: string }).type;
      return {
        status: clientStatus,
        message: type === 'entity.too.large' ? 'El cuerpo de la petición es demasiado grande' : 'La petición no es válida (revisa el formato del cuerpo)',
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2002': {
          const target = JSON.stringify(exception.meta?.target ?? '');
          return {
            status: 409,
            message: /upc_?code/i.test(target) ? 'El UPC ya existe en el catálogo' : 'Ya existe un registro con ese valor único',
          };
        }
        case 'P2025':
          return { status: 404, message: 'El registro solicitado no existe' };
        case 'P2003':
          return { status: 400, message: 'Referencia inválida a un registro relacionado' };
      }
    }

    return { status: 500, message: 'Error interno del servidor. Indica el correlationId al equipo de soporte.' };
  }
}
