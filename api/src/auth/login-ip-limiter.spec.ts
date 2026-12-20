import { HttpException } from '@nestjs/common';
import { LoginIpLimiter } from './login-ip-limiter';

describe('LoginIpLimiter', () => {
  it('bloquea una IP al superar el límite aunque cambie de correo, y la libera pasada la ventana', () => {
    const limiter = new LoginIpLimiter();
    for (let i = 0; i < 30; i++) limiter.hit('1.2.3.4', 30, 60_000, 1_000);
    expect(() => limiter.hit('1.2.3.4', 30, 60_000, 2_000)).toThrow(HttpException);
    expect(() => limiter.hit('1.2.3.4', 30, 60_000, 70_000)).not.toThrow();
  });

  it('no afecta a otras IP', () => {
    const limiter = new LoginIpLimiter();
    for (let i = 0; i < 30; i++) limiter.hit('1.2.3.4', 30, 60_000, 1_000);
    expect(() => limiter.hit('5.6.7.8', 30, 60_000, 1_000)).not.toThrow();
  });
});
