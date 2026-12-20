import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/** En el login el límite se cuenta por IP + correo: frena fuerza bruta sobre una cuenta sin bloquear a toda una oficina. */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return req.path === '/auth/login' && email ? `${req.ip}|${email}` : String(req.ip);
  }
}
