import { NextRequest, NextResponse } from 'next/server';

/**
 * Comodidad de navegación: sin cookies de sesión, ir directo a /login.
 * La seguridad real está en la API (cada endpoint valida el token y el rol); esto no es un control de acceso.
 */
export function middleware(request: NextRequest) {
  const hasSession = request.cookies.has('access_token') || request.cookies.has('refresh_token');
  if (!hasSession) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|login).*)'],
};
