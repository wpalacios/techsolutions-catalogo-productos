# Análisis de seguridad

Fecha: 2026-12-19. Alcance: API NestJS (`api/`), Front Next.js (`web/`), `docker-compose.yml`, `api/Dockerfile`, scripts de configuración y repositorio git.

## 1. Resumen ejecutivo

Cuatro revisores independientes (autenticación y secretos, API y datos, Front e infraestructura, pruebas de intrusión dinámicas) entregaron 34 observaciones. Tras una verificación adversarial (releer el código citado y reproducir con `curl` no destructivo contra la API en `:3000` y el Front en `:3001`), se consolidaron **22 hallazgos únicos**:

| Severidad | Cantidad | Estado |
|---|---|---|
| Alta | 1 | Abierto (H-01) |
| Media | 0 | Un hallazgo reportado como media se bajó a baja (H-04) |
| Baja | 9 | 3 abiertos, 1 no verificado en ejecución, 5 riesgo aceptado |
| Informativa | 12 | Sin acción obligatoria |

**Veredicto:** el diseño de seguridad es sólido para una prueba técnica (JWT HS256 fijado, cookies httpOnly + SameSite=Strict, refresh rotativo con hash SHA-256, argon2id, CSRF por cabecera, roles en el servidor, Prisma parametrizado, validación con lista blanca, cabeceras de seguridad, sin secretos versionados). **Sin embargo, hay un defecto real que invalida un control que el README presenta como defensa contra fuerza bruta:** los límites de intentos de login se evaden enviando un `X-Forwarded-For` falsificado a través del Front (H-01), reproducido por nosotros incluso desde una IP no loopback de la red local. Se recomienda corregirlo antes de dar la entrega por cerrada o, como mínimo, documentarlo. El resto son endurecimientos menores y riesgos ya aceptados.

No se modificó código fuente: este documento solo registra hallazgos y recomendaciones.

## 2. Alcance y metodología

1. **Cuatro lentes independientes:** (a) autenticación, sesión, secretos e historial git; (b) controladores, validación, datos y errores; (c) Front, cabeceras, dependencias, Docker; (d) pruebas de intrusión dinámicas (JWT manipulados, CSRF, roles, entradas hostiles, `X-Forwarded-For`).
2. **Verificación adversarial** (esta fase): cada hallazgo se intentó refutar releyendo el código o reproduciéndolo. Se eliminaron duplicados, se bajó la severidad de los exagerados y se subió la de uno subestimado.
3. **Pruebas dinámicas propias de esta fase** (todas no destructivas, correos inexistentes del dominio `x.test` para los límites, un solo login de `manager`):
   - Login por el Front con `X-Forwarded-For` rotatorio: 12 de 12 respuestas 401 (sin 429). Sin el encabezado: 10 respuestas 401 y luego 429.
   - Lo mismo desde la IP de la red local (no loopback) contra el Front: 12 de 12 respuestas 401 (límite evadido). Contra la API directa (`:3000`) con encabezado falsificado: 10 respuestas 401 y luego 429 (la API ignora el encabezado de un cliente no loopback).
   - `POST /auth/refresh` con la cookie `refresh_token=j:{"a":1}`: 500.
   - `GET /products?search=a%00b` y `GET /categories/%00/subcategories` (rol manager): ambos 500.
   - `GET /health` sin autenticación: 200. `search=%` devuelve el catálogo completo (109).
4. **Qué no se hizo:** no se levantó el compose (no se podían tocar los servicios en marcha), no se ejecutó el borrado total de sesiones por reutilización de refresh (habría cerrado sesiones usadas por otros agentes), no se escaneó ninguna imagen, no se probaron ataques cruzados de origen desde un navegador real.

## 3. Modelo de amenazas breve

| Activo | Amenaza | Actor |
|---|---|---|
| Cuentas admin/manager | Fuerza bruta, enumeración, robo de sesión | Atacante remoto que alcanza el Front |
| Catálogo (integridad) | Escritura por un manager, CSRF, mass assignment, inyección | Usuario autenticado o sitio malicioso |
| Disponibilidad | Peticiones masivas, entradas que provocan 500 | Atacante anónimo o autenticado |
| Secretos | Fuga en repositorio, imagen o logs | Quien acceda al código o la imagen |
| Base de datos | Credenciales por defecto, rol con DDL | Atacante en la máquina local o red |

Fronteras de confianza: navegador a Front (`:3001`), Front a API (`:3000`, reescritura `/api/*`), API a PostgreSQL (`127.0.0.1:55432`). Se asume un operador de confianza para los CLI (carga y restablecer contraseña).

## 4. Hallazgos verificados

Estados: **abierto**, **riesgo aceptado** (ya documentado o justificado), **no verificado** (deducción sin ejecución). "Reproducido" indica que se ejecutó en esta fase.

| ID | Severidad | Estado | Ubicación | Escenario y evidencia | Recomendación |
|---|---|---|---|---|---|
| H-01 | **Alta** | Abierto, reproducido | `api/src/main.ts:14` (`trust proxy` = `loopback`), `api/src/common/app-throttler.guard.ts`, `api/src/auth/login-ip-limiter.ts`, `web/next.config.mjs` (rewrite `/api`) | El Front reenvía a la API con `X-Forwarded-For` tal como lo envía el cliente. La API confía en el salto loopback (Next) y toma la IP del encabezado, de modo que quien lo rota anula los tres límites (10/min por IP+correo, 30/min por IP). Evidencia: 12 intentos con encabezado rotatorio, todos 401, tanto desde loopback como desde la IP de la red local; sin encabezado el intento 11 da 429; contra la API directa desde un cliente no loopback el encabezado se ignora y el 429 aparece. Efecto: fuerza bruta sin tope contra cualquier cuenta (p. ej. `admin@prueba.local`) por la entrada principal. Mitigan solo el coste de argon2id y la longitud de la contraseña; no hay bloqueo de cuenta. No se verificó por qué Next no sustituye el encabezado, solo el comportamiento observado. | Que el salto confiable fije la IP real y descarte el encabezado del cliente (route handler/proxy que sobrescriba `X-Forwarded-For` con la IP del socket, o proxy inverso que lo haga) y fijar `TRUST_PROXY` al número exacto de saltos. Añadir prueba e2e que envíe el encabezado falsificado vía `/api` y espere 429. Opcional: tope adicional por correo sin IP. Mientras tanto, documentarlo en el README. |
| H-02 | Baja | Abierto, reproducido | `api/src/products/dto/product.dto.ts` (`search`, `upcDescription`), `api/src/catalog/catalog.controller.ts` (`categoryCode`) | Un byte NUL (`%00`) en `search` o en el código de categoría produce 500 (PostgreSQL lo rechaza y el filtro no mapea el error de Prisma) y una traza en el log. El 500 no expone detalles. Requiere sesión. Para `upcDescription` con `\u0000` es una deducción no ejecutada (evitamos crear datos). | Rechazar NUL con `Matches`/`Transform`, validar `categoryCode` con el mismo patrón del DTO y, opcionalmente, mapear errores de datos inválidos de Prisma a 400. |
| H-03 | Baja | Abierto, reproducido | `api/src/auth/auth.service.ts` (`hashToken`, `refresh`, `logout`), `auth.controller.ts` | `cookie-parser` convierte `refresh_token=j:{...}` en un objeto; `createHash.update` lanza TypeError y la respuesta es 500 (cookie basura normal: 401). Endpoint público; solo exige `X-Requested-With`. Sin fuga de información. | Validar `typeof rawToken === 'string'` y una longitud máxima antes del hash, en refresh y logout; responder 401. Prueba unitaria con cookie no cadena. |
| H-04 | Baja | No verificado | `docker-compose.yml` (`TRUST_PROXY: ${TRUST_PROXY:-loopback}`), `api/src/main.ts` | Con la API en contenedor y el Front en el host, la conexión llegaría desde el gateway del puente de Docker, no loopback: todos los usuarios compartirían el cubo de 30 logins/min y 120 peticiones/min (denegación de servicio lógica). Un revisor lo calificó media; se baja porque es una deducción sin ejecución y el compose publica la API solo en `127.0.0.1`. Una configuración demasiado amplia (`true`) tendría el efecto opuesto (H-01). | Documentar que `TRUST_PROXY` debe apuntar al salto real (subred de la red de compose o IP del Front), nunca `true`; verificar en ejecución que la IP vista es la del cliente. |
| H-05 | Baja | Riesgo aceptado | `api/src/auth/jwt-auth.guard.ts`, `api/src/auth/auth.constants.ts` | El access token (15 min) sigue válido tras logout, reset de contraseña o cambio de rol, porque el guard no consulta la base. Reproducido por un revisor: tras logout, `/auth/refresh` da 401 pero `/auth/me` con el Bearer anterior da 200. Ya figura en el README ("Otros supuestos"), por lo que se descarta la afirmación de que no estuviera documentado. | Si se quiere cerrar: `tokenVersion` en `users` comparado con el claim, o TTL menor. |
| H-06 | Baja | Riesgo aceptado | `scripts/setup.mjs`, `docker-compose.yml` (`POSTGRES_PASSWORD:-prueba123`, mismo rol para migrar y atender), README | Contraseñas de la base y de los usuarios semilla conocidas (las fija el enunciado), y la API usa el rol propietario de la base (puede hacer DDL si se compromete). Mitigaciones: puertos publicados solo en `127.0.0.1`; el compose exige `JWT_SECRET` y deja vacías las contraseñas semilla (la carga falla sin ellas); README las declara solo para desarrollo. | En un entorno real: sin valor por defecto (`${POSTGRES_PASSWORD:?...}`), rol de migración distinto del de ejecución, aviso del CLI si se usan contraseñas conocidas con `NODE_ENV=production`. |
| H-07 | Baja | Riesgo aceptado | `api/package.json` (prisma 6.19.3), `web/package.json` (next 15.5.31) | `npm audit` en `api/`: 25 vulnerabilidades (21 moderadas, 4 altas, todas de la cadena `prisma` → `@prisma/config` → `deepmerge-ts`/`effect`). En `web/`: 2 (1 moderada, 1 alta, `postcss` empaquetado en `next`). En `e2e/`: 0. No hay ruta de explotación remota: son código de compilación o del CLI de Prisma que lee el esquema del propio repositorio. | Actualizar `prisma`; cerrar la de `next` al subir de versión mayor con las pruebas e2e como red de seguridad (no usar `audit fix --force` a ciegas). |
| H-08 | Baja | Riesgo aceptado | `web/next.config.mjs` | La CSP del Front permite `'unsafe-inline'` en `script-src` y `style-src` (necesario para la hidratación del App Router sin nonce). Sin punto de inyección conocido: 0 usos de `dangerouslySetInnerHTML`, `innerHTML`, `localStorage` o `sessionStorage` en `web/src`; la sesión es httpOnly. El resto de la CSP es estricto. | CSP con nonce y `strict-dynamic` desde el middleware. |
| H-09 | Baja | Abierto, reproducido | Procesos en `:3000` y `:3001` | API y Front escuchan en todas las interfaces y se alcanzaron desde la IP de la red local. La base de datos solo escucha en `127.0.0.1`. Agrava H-01 al permitir fuerza bruta desde la LAN. | En desarrollo enlazar a `127.0.0.1`, o documentar que es solo para desarrollo. |
| H-10 | Baja | Riesgo aceptado | `api/src/auth/login-ip-limiter.ts` | Límites en memoria de una sola instancia y sin bloqueo de cuenta (decisión deliberada para no permitir dejar fuera al usuario real). No frena ataques distribuidos. | Almacén compartido (Redis) y WAF al escalar. |
| I-01 | Informativa | Abierto | `auth.controller.ts` (`@SkipCsrf` en login) | Posible "login CSRF". Un revisor lo calificó baja; se baja a informativa: exige `Content-Type: application/json` (preflight), CORS permite solo `http://localhost:3001` y las cookies son SameSite=Strict. No se probó el ataque desde otro origen. | Exigir `X-Requested-With` también en login (el Front ya lo envía). |
| I-02 | Informativa | Aceptado | `api/src/health/health.controller.ts` | `GET /health` es público y sin límite (requisito de HU-E2); ejecuta `SELECT 1`. Reproducido (200 sin datos sensibles). Un revisor lo calificó baja. | Limitarlo en el proxy inverso o cachear 1-2 s; no exponerlo fuera de la red interna en producción. |
| I-03 | Informativa | Abierto | `auth.controller.ts` (cookie de refresh) | `refresh_token` con `Path=/` viaja en todas las peticiones; es httpOnly, SameSite=Strict y mismo origen. | Acotar a `/api/auth` solo si se despliega siempre tras el proxy. |
| I-04 | Informativa | Aceptado | `docker-compose.yml` (`COOKIE_SECURE:-false`) | Con `NODE_ENV=production` las cookies salen sin `Secure` por defecto porque la demo es HTTP. | Con HTTPS real, `COOKIE_SECURE=true` (ya documentado en `docs/contenedores.md`). |
| I-05 | Informativa | Abierto | `api/src/cli/reset-password.ts` | El CLI imprime la contraseña temporal (96 bits, argon2id, revoca refresh tokens) y no hay flujo de cambio ni expiración. Requiere acceso de operador. | Ejecutarlo solo en terminal de confianza; flujo de cambio de contraseña fuera del alcance del PDF. |
| I-06 | Informativa | Abierto, reproducido | `api/src/products/products.service.ts` | `%` y `_` actúan como comodines en `search` (con `%` devuelve 109). Sin inyección ni impacto de seguridad. | Escapar `% _ \` o documentarlo. |
| I-07 | Informativa | Abierto | `api/src/common/all-exceptions.filter.ts` | El 400 por JSON malformado incluye el texto del parser de V8. | Mensaje genérico unificado. |
| I-08 | Informativa | Aceptado | `products.service.ts` (`addedBy`, `modifiedBy`) | El manager ve los correos de quienes crearon o modificaron productos (requisito del PDF). No se expone `passwordHash`. | Alias en lugar de correo si el modelo crece. |
| I-09 | Informativa | Abierto, no reproducido por esta fase | `POST /products` | Un revisor reportó que un campo `__proto__` en el body da 201 en lugar de 400 sin efecto observable (producto creado con datos esperados, auditoría fijada por el servidor). No se reprodujo para no crear datos. | Opcionalmente rechazar la clave. |
| I-10 | Informativa | Abierto | `auth.module.ts`, `jwt-auth.guard.ts` | Los JWT no llevan `iss` ni `aud`. Un solo servicio y un solo secreto: sin riesgo hoy. | Añadirlos si se suman servicios que compartan secreto. |
| I-11 | Informativa | Aceptado | `docker-compose.yml` (adminer, perfil `tools`) | Cliente web de la base, perfil opcional, `127.0.0.1:8080`, versión fija `4.8.1`. No se escaneó la imagen. | Solo desarrollo. |
| I-12 | Informativa | Abierto (documentación) | `README.md` (supuestos, nota de `npm audit`) | El README dice que las altas son de "herramientas de compilación", pero el CLI de Prisma viaja en la imagen de runtime (corre en `migrate deploy` al arrancar, sin entrada externa). `npm audit --omit=dev` mostrará 4 altas. | Precisar la redacción (la integra la sesión principal). |

## 5. Hallazgos descartados, mitigados o reclasificados

| Observación | Decisión | Motivo |
|---|---|---|
| "Evasión de límites por XFF solo desde loopback, baja" (revisor 1) | **Reclasificada a alta (H-01)** | Su prueba fue local. Reproducido desde una IP de la red local contra el Front: el encabezado se respeta. |
| "TRUST_PROXY en Docker, media" (revisor 2) | Bajada a baja (H-04) | Sin ejecución, el compose publica en `127.0.0.1`. |
| "El access token no figura como riesgo aceptado en el README" (revisor 2) | **Refutada** | Está en la sección "Otros supuestos" del README. |
| Middleware del Front basado solo en la cookie | Mitigado, no es hallazgo | El comentario lo declara comodidad de navegación; la API valida cada petición. Con `x-middleware-subrequest` sigue redirigiendo (Next 15.5.31 no es vulnerable a CVE-2025-29927) y un `Host` falso no se refleja. |
| Rewrite `/api` como SSRF o escape de ruta | Descartado | Destino fijo por `API_URL`; `/api/..%2f..%2fhealth` da 404. Solo se expone `/health` (inocuo). |
| Detección de reutilización de refresh "no verificada en vivo" | No es un defecto | Limitación de la prueba (la rama de revocación total no se ejecutó para no cerrar sesiones ajenas). Verla en `auth.service.spec.ts`. |
| Secretos en el historial git | Descartado | Sin `.env`, claves ni certificados versionados; solo plantillas y contraseñas de desarrollo documentadas. |
| JWT con `alg: none`, otro secreto, claims alterados, expirado, firma vacía | Descartado | 6 casos devolvieron 401 (revisores 1, 2 y 4). |

## 6. Matriz de controles implementados

Evidencia: R = revisado en código, E = ejecutado por un revisor o por esta fase.

| Control | Referencia | Evidencia |
|---|---|---|
| JWT HS256 fijado en firma y verificación; 15 min; `jti` aleatorio; validación de `sub` y rol | ASVS V3 / API2:2023 | R; E (`alg: none` y otros 5 casos: 401) |
| Secreto mínimo de 32 caracteres, la API no arranca sin él; compose aborta sin `JWT_SECRET` | ASVS V2.10 / API8 | R |
| Cookies httpOnly, SameSite=Strict, `Secure` en producción o con `COOKIE_SECURE`; refresh no se devuelve en el body | ASVS V3.4 | E |
| Refresh rotativo, solo hash SHA-256 en BD, rotación atómica, revocación total ante reutilización fuera de 10 s | ASVS V3.3 | R; E parcial (rotación y 401 del token usado) |
| argon2id, hash de relleno y mensaje único (sin enumeración ni temporización) | ASVS V2.4, V2.2 / API2 | R |
| Límites de login 10/min por IP+correo y 30/min por IP, 120/min global | ASVS V2.2.1 / API4 | E; **evadibles por XFF vía el Front (H-01)** |
| Autorización por rol en el servidor (manager recibe 403 en POST, PATCH, DELETE y `exists`) | ASVS V4 / API1, API5 | E (Bearer y cookie) |
| CSRF: `refresh` y `logout` exigen `X-Requested-With` o Bearer | ASVS V4.2.2 | E (403 sin la cabecera) |
| CORS con lista blanca; origen ajeno sin `Access-Control-Allow-Origin` | API8 | E |
| Validación con lista blanca, `forbidNonWhitelisted`, tipos y rangos (`pageSize` máx. 500; descripción máx. 255; ids) | ASVS V5 / API3, API6 | E (campos extra 400, ids hostiles 400/404, cuerpo de 2 MB 413) |
| Sin inyección SQL: Prisma parametrizado; único `$queryRaw` es `SELECT 1` | ASVS V5.3 | R; E (`' OR 1=1--` sin efecto) |
| Integridad en BD: UNIQUE `upc_code`, CHECK 12 dígitos, FK RESTRICT, 409 por duplicado | ASVS V5 | R; E |
| DELETE real para borrar; `GET /products/:id/delete` da 404 | ASVS V4.3 | E |
| Errores uniformes con `correlationId`, sin traza ni SQL; `X-Correlation-Id` entrante validado | ASVS V7, V8 | E |
| Cabeceras: helmet en la API; CSP, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, Permissions-Policy y HSTS en producción en el Front; sin `X-Powered-By` | ASVS V14.4 / API8 | E |
| Sin XSS por diseño (0 usos de `dangerouslySetInnerHTML`, `innerHTML`, `localStorage`) | ASVS V5.3 | R |
| Contenedor no root, imagen multi-etapa, `.dockerignore` excluye `.env*`, puertos solo en `127.0.0.1`, healthchecks | ASVS V14.1 | R; E (documentado en `docs/contenedores.md`) |
| Sin secretos versionados; `.gitignore` cubre `.env` | ASVS V6 / V14.3 | R (`git ls-files`, búsqueda en historial) |
| Carga CSV solo por CLI, transaccional e idempotente; rechazos en `import_rejects` | API10 | R |

## 7. Desviaciones del PDF por seguridad

Según el README, aprobadas. Se valida aquí el riesgo que evitan:

| Desviación | Riesgo que evita |
|---|---|
| Login por `POST` con credenciales en el body | Credenciales en URL, historial, logs y `Referer` (CWE-598) |
| `DELETE /products/:id` en lugar de `GET` para borrar | Borrados por prefetch, rastreadores o enlaces (CSRF por GET); verificado: `GET .../delete` da 404 |
| Cookies httpOnly en vez de `localStorage` | Robo de token por XSS (CWE-922) |
| Refresh token rotativo con hash en BD | Reutilización de tokens robados y filtración de BD |
| Auditoría (`AddedBy`/`ModifiedBy`) fijada por el servidor | Suplantación del autor por el cliente (mass assignment); verificado: enviarlos da 400 |
| Errores con `correlationId` sin detalle interno | Fuga de trazas, SQL y estructura (CWE-209) |
| UPC como `CHAR(12)` con CHECK de 12 dígitos | Pérdida de ceros a la izquierda e importaciones inválidas |
| Carga por CLI, sin endpoint HTTP | Superficie de ataque por subida de archivos y rutas arbitrarias |
| Contraseñas con argon2id y restablecimiento por CLI | Contraseñas legibles en BD o respaldos (CWE-256) |
| Límites de intentos de login | Fuerza bruta (CWE-307); **hoy evadibles por H-01** |

## 8. Riesgos aceptados y justificación

- **H-05 (token de acceso vigente hasta 15 min):** compromiso de JWT corto sin consulta a la base; el refresh sí se revoca al instante.
- **H-06 (credenciales de desarrollo, mismo rol de base):** las fija el enunciado; puertos solo en `127.0.0.1`; documentado como solo desarrollo.
- **H-07 (`npm audit`):** sin ruta de explotación remota; el arreglo en el Front exige un salto mayor de Next.
- **H-08 (`unsafe-inline`):** requerido por la hidratación sin nonce; sin puntos de inyección y sesión httpOnly.
- **H-10 (límite en memoria, sin bloqueo de cuenta):** una instancia, y el bloqueo permitiría dejar fuera al usuario real.
- **I-02, I-04, I-08, I-11:** requisito del PDF, demostración local en HTTP, dato exigido por el PDF y herramienta de desarrollo, respectivamente.

H-01 no debe tratarse como riesgo aceptado: contradice lo que el README afirma que protege.

## 9. Recomendaciones priorizadas para producción

1. **Corregir H-01:** fijar la IP real en el salto de entrada, descartar `X-Forwarded-For` del cliente, `TRUST_PROXY` con el número exacto de saltos, y prueba e2e que lo cubra. Enlazar a `127.0.0.1` en desarrollo (H-09).
2. Validar `typeof` y longitud de la cookie de refresh (H-03) y rechazar NUL en `search`, `upcDescription` y `categoryCode` (H-02); añadir pruebas.
3. Documentar `TRUST_PROXY` para Docker y verificarlo en ejecución (H-04).
4. Sin valores por defecto para `POSTGRES_PASSWORD`; rol de base distinto para migrar y para atender (H-06).
5. Actualizar `prisma` y planificar la subida de Next (H-07); precisar el README (I-12).
6. CSP con nonce (H-08); `X-Requested-With` en login (I-01).
7. Si se escala: Redis para los límites, WAF, `tokenVersion` para invalidar tokens, `iss`/`aud`, escaneo de imágenes y HTTPS con `COOKIE_SECURE=true`.

## 10. Limitaciones del análisis

- No se leyó `.env`, `.env.example` ni otros archivos de entorno (lectura denegada por política): no se pudo auditar su contenido.
- No se levantó `docker-compose.yml` en esta fase; H-04 es una deducción. El comportamiento de la IP dentro de la red de Docker no se midió.
- No se probó la rama de revocación total por reutilización de refresh token ni la expiración real de un access token.
- No se probaron ataques desde un navegador real con otro origen (CSRF, CORS) más allá de `curl`, ni escaneo automatizado (DAST) ni análisis estático (SAST).
- No se escanearon imágenes de contenedor (`adminer:4.8.1`, `node:22-alpine`) ni se revisó la cadena de suministro más allá de `npm audit`.
- La prueba de evasión de límites se hizo con la API y el Front en modo desarrollo/local; un despliegue con otro proxy podría comportarse distinto.
- Las pruebas dinámicas se limitaron a pocas decenas de peticiones; no se evaluó rendimiento ni resistencia a carga.
