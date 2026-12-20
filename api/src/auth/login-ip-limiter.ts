import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

/**
 * Límite de intentos de login por IP (sin importar el correo). Complementa el límite por IP + correo del throttler:
 * sin esto, un script podría probar una contraseña común contra miles de correos distintos sin tocar ningún tope.
 * Es en memoria (una instancia de la API); con varias instancias habría que moverlo a un almacén compartido.
 */
@Injectable()
export class LoginIpLimiter {
  private readonly hits = new Map<string, number[]>();

  hit(ip: string, limit = 30, windowMs = 60_000, now = Date.now()): void {
    const recent = (this.hits.get(ip) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) {
      this.hits.set(ip, recent);
      throw new HttpException('Demasiados intentos de inicio de sesión. Espera un minuto e inténtalo de nuevo.', HttpStatus.TOO_MANY_REQUESTS);
    }
    recent.push(now);
    this.hits.set(ip, recent);
    if (this.hits.size > 10_000) this.sweep(now, windowMs);
  }

  private sweep(now: number, windowMs: number): void {
    for (const [ip, times] of this.hits) {
      if (times.every((t) => now - t >= windowMs)) this.hits.delete(ip);
    }
  }
}
