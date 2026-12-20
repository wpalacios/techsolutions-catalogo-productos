# Pirámide de pruebas

Este documento describe la estrategia de pruebas automatizadas del proyecto, qué cubre cada capa y cuántas pruebas hay. Todas las cifras de esta página provienen de ejecuciones reales (ver "Cómo ejecutarlas").

```
            /\
           /  \     E2E y UAT (Playwright, navegador real)      -> ver sección propia
          /----\
         /      \   Integración (AppModule real + Prisma simulado, por HTTP)   85 pruebas
        /--------\
       /          \ Unitarias (servicios, guards, pipes, filtro, parser CSV)    142 pruebas
      /------------\
```

Total en Jest: **227 pruebas en 15 suites** (54 preexistentes + 173 nuevas), todas en verde con `npm test`.

## Cómo ejecutarlas

| Comando | Qué hace |
|---|---|
| `npm test` (desde la raíz) | Ejecuta todas las suites de Jest (unitarias + integración). No necesita base de datos ni `.env`. |
| `cd api && npx jest --coverage` | Igual, con informe de cobertura (la configuración en `api/package.json` mide todo `src/` salvo `main.ts`, `cli/` y los `.spec.ts`). |
| `cd api && npx jest src/integration.spec.ts` | Solo la capa de integración. |

Restricciones de diseño: solo se usa lo ya instalado (jest, ts-jest, @nestjs/testing); sin supertest (se usa `fetch` nativo de Node 22 contra `app.listen(0)`); Prisma siempre está simulado, así que ninguna prueba toca PostgreSQL ni los puertos 3000, 3001 o 55432. Las variables de entorno necesarias las fija `api/test/setup-env.ts`.

## Capa unitaria (142 pruebas)

Rápida y aislada: cada clase se prueba con sus dependencias simuladas.

| Archivo | Pruebas | Qué cubre |
|---|---|---|
| `api/src/auth/auth.service.spec.ts` | 12 | login (ok, contraseña mala, usuario inexistente con hash de relleno), refresh (rotación, reutilización fuera del margen revoca todas las sesiones, dentro del margen solo rechaza, expirado, carrera con `count` distinto de 1), logout |
| `api/src/auth/auth.controller.spec.ts` | 7 | cookies httpOnly + SameSite=Strict, `Secure` por defecto en producción y forzado con `COOKIE_SECURE`, el refresh no devuelve `accessToken`, logout, límite por IP |
| `api/src/auth/guards.spec.ts` (previa) | 14 | JwtAuthGuard (HS256, alg:none, expirado), RolesGuard, CsrfGuard |
| `api/src/auth/login-ip-limiter.spec.ts` (previa) | 2 | límite por IP |
| `api/src/users/users.service.spec.ts` | 8 | `ensureSeedUsers` idempotente, error si faltan `SEED_*`, `resetPassword` revoca sesiones, normalización de correo |
| `api/src/common/all-exceptions.filter.spec.ts` | 12 | HttpException, Prisma P2002/P2025/P2003, errores 4xx del parser, 500 genérico sin stack y con `correlationId` |
| `api/src/common/common.spec.ts` | 24 | `ParseIdPipe` (límites 0, 1, 2147483647, 2147483648, no numéricos), middleware `correlationId` (acepta y rechaza ids), `AppThrottlerGuard.getTracker` |
| `api/src/config/env.validation.spec.ts` | 5 | `validateEnv` (secreto de 31 vs 32 caracteres, errores acumulados sin filtrar el secreto) |
| `api/src/catalog/catalog.controller.spec.ts` | 3 | listado, mayúsculas/espacios, 404 |
| `api/src/health/health.controller.spec.ts` | 2 | ok y 503 sin filtrar el error técnico |
| `api/src/import/csv-parser.edge.spec.ts` | 9 | comillas multilínea, CRLF, BOM, comilla sin cerrar, fila final en blanco, archivo vacío |
| `api/src/import/import.service.spec.ts` | 6 | transacción simulada: resumen, idempotencia, no sobrescribe productos existentes, rechazos persistidos, encabezado inválido |
| `api/src/import/csv-import.spec.ts` (previa) | 16 | validación de filas y CSV oficial (120 filas, 109 productos, 10 rechazos, 1 duplicado exacto) |
| `api/src/products/products.spec.ts` (previa) | 22 | DTO y reglas de negocio de productos |

## Capa de integración (85 pruebas)

`api/src/integration.spec.ts` + `api/test/create-app.ts`. Levanta el `AppModule` real (guards, pipe de validación y filtro de excepciones GLOBALES reales, más helmet, correlationId y cookie-parser en el mismo orden que `main.ts`) con `PrismaService` reemplazado por un mock, y llama por HTTP real.

- Autenticación (10): cookies httpOnly + SameSite=Strict, `accessToken` en el body del login, 401 genérico idéntico para usuario inexistente y contraseña mala, login por GET inexistente, 401 sin token / basura / alg:none, `/auth/me`, refresh sin `accessToken` en el body, refresh sin cookie, CSRF en refresh, logout.
- Límite de intentos (1): el intento 11 al mismo correo responde 429 con la forma estándar.
- Matriz de roles (29: 9 endpoints x 3 actores = 27 pruebas, más 2): anónimo, admin y manager para cada endpoint; verificación de que el manager no escribe en la BD; token con rol falsificado.
- CSRF, validación y errores (28 pruebas, incluidas las parametrizadas): `X-Requested-With` obligatorio con cookie y no con Bearer, un mensaje por campo obligatorio, UPC mal formado, rechazo de `token`, `dateAdded`, `addedBy`, `updatedDate`, `modifiedBy`, `id` e `isAdmin` en el body, 409 por UPC repetido, 400 por subcategoría ajena, auditoría fijada por el servidor, 404 de id inexistente y fuera de rango, 400 de JSON malformado, 413 de cuerpo grande, 500 genérico sin stack, forma uniforme `{statusCode,error,message,correlationId}`, `correlationId` entrante.
- Consulta y salud (17): `X-Total-Count`, fechas UTC ISO 8601, paginación (skip/take, tamaño por defecto 50, máximo 500), parámetros inválidos, búsqueda, `/health` 200 y 503, 404 de ruta inexistente.

## Trazabilidad HU/CA -> pruebas

CA = criterio de aceptación del PDF (columna `#` de cada HU). Se indica entre paréntesis las desviaciones aprobadas por seguridad (ver README).

| HU / CA | Pruebas principales |
|---|---|
| HU-01 CA-3/4 (carga completa y resumen) | `csv-import.spec.ts` (CSV oficial sin perder filas), `import.service.spec.ts` (resumen, rechazos persistidos) |
| HU-01 CA-5 (idempotencia) | `import.service.spec.ts` (re-ejecución, no sobrescribe existentes) |
| HU-01 CA-6 (usuarios iniciales) | `users.service.spec.ts` (creación e idempotencia) |
| HU-01 CA-1/2 (relaciones del modelo) | Sin prueba automática en esta capa (las garantiza el esquema Prisma/PostgreSQL); hueco conocido |
| HU-02 CA-1 (listado) | `integration.spec.ts`: listado con campos y fechas ISO |
| HU-02 CA-3 (404) | `common.spec.ts` (ParseIdPipe), `products.spec.ts`, `integration.spec.ts` (404 en GET/PATCH/DELETE, id fuera de rango) |
| HU-02 CA-4 (obligatorios, 400) | `products.spec.ts`, `integration.spec.ts` (un mensaje por campo, UPC inválido) |
| HU-02 CA-5 (UPC duplicado) | `products.spec.ts`, `integration.spec.ts` (409) |
| HU-02 CA-6 (subcategoría pertenece a categoría) | `products.spec.ts`, `integration.spec.ts` (400), `catalog.controller.spec.ts` |
| HU-02 CA-7 (auditoría; desviación: fijada por el servidor) | `products.spec.ts`, `integration.spec.ts` (usuario del token, rechazo de `dateAdded`/`addedBy`) |
| HU-02 CA-9 (token en el body; desviación: cookie/Bearer) | `integration.spec.ts` (`token` en el body se rechaza con 400) |
| HU-02 CA-10 (error técnico; desviación: correlationId) | `all-exceptions.filter.spec.ts`, `integration.spec.ts` (500 sin stack) |
| HU-02 CA-2/8 (detalle, confirmar eliminación) | Detalle por API en integración; la confirmación es de UI (capa E2E) |
| HU-03 CA-1 (login; desviación: POST, cookies) | `auth.service.spec.ts`, `auth.controller.spec.ts`, `integration.spec.ts` |
| HU-03 CA-2 (credenciales inválidas; desviación: mensaje genérico) | `auth.service.spec.ts`, `integration.spec.ts` |
| HU-03 CA-3 (401 sin token) | `guards.spec.ts`, `integration.spec.ts` (sin token, basura, alg:none) |
| HU-03 CA-4 (sesión en el Front; desviación: cookies) | `auth.controller.spec.ts`, `integration.spec.ts` (el flujo de UI va en E2E) |
| HU-03 CA-5 (manager 403) | `guards.spec.ts`, matriz de roles en `integration.spec.ts` |
| HU-03 CA-6 (logout) | `auth.service.spec.ts`, `auth.controller.spec.ts`, `integration.spec.ts` |
| HU-04 CA-1/2 (manager consulta) | matriz de roles (manager 200 en listado y detalle) |
| HU-04 CA-3 (sin botones de escritura) | Solo UI: capa E2E |
| HU-04 CA-4 (403 directo en API) | `integration.spec.ts` (manager 403 y BD sin modificar) |
| HU-E1 (Jest) | las 15 suites |
| HU-E2 (/health) | `health.controller.spec.ts`, `integration.spec.ts` (200 y 503) |
| HU-E3 (selects dependientes) | API en `catalog.controller.spec.ts`; comportamiento en UI: capa E2E |

## Cobertura (medida con `npx jest --coverage`, solo `src/` sin `main.ts` ni `cli/`)

| Módulo | Líneas |
|---|---|
| auth | 97,69 % |
| products (incluye dto) | 100 % (service/controller), 94,73 % (dto) |
| common | 100 % |
| import | 96,27 % |
| catalog | 100 % |
| health | 100 % |
| users | 97,61 % |
| config | 100 % |
| prisma | 75 % (`PrismaService` real no se instancia: está simulado a propósito) |
| **Total** | **97,66 % líneas** (96,46 % sentencias, 89,28 % ramas, 93,68 % funciones) |

La cobertura mide ejecución, no corrección: por eso se verificaron las pruebas con mutaciones (siguiente sección).

## Verificación por mutación manual

Se rompió a propósito la regla en el código de producción, se confirmó que las pruebas fallan y se revirtió el cambio (`git status` confirma que no hay cambios en el código de producción).

| Mutación temporal | Resultado |
|---|---|
| `roles.guard.ts`: la comprobación de rol pasa a `if (false)` | 6 pruebas fallan (matriz de roles del manager y `RolesGuard`) |
| `auth.service.ts`: margen de gracia `>` pasa a `<` | 2 pruebas fallan (reutilización dentro y fuera del margen) |
| `csrf.guard.ts`: se agrega `return true` antes del `throw` | 4 pruebas fallan (unitaria y 3 de integración) |

## Defectos y huecos conocidos

1. **`GET /health` con la BD caída (503) no informa `database: "down"`**. `AllExceptionsFilter` (`api/src/common/all-exceptions.filter.ts`, método `translate`, rama `HttpException`, líneas 36-38) toma `body.message ?? exception.message` y descarta el objeto `{ status, api, database }` que lanza `HealthController` (`api/src/health/health.controller.ts`, línea 22). El cuerpo real es `{"statusCode":503,"error":"Service Unavailable","message":"Service Unavailable Exception",...}`; el código HTTP 503 sí es correcto, por lo que el healthcheck de Docker funciona, pero HU-E2 pide reportar el estado de la conexión. Registrado con `it.failing` en `integration.spec.ts` (pasa mientras el defecto exista y empezará a fallar al corregirlo). No se corrigió porque esta tarea no modifica código de producción.
2. El mensaje de un JSON malformado conserva el texto del parser ("Unexpected end of JSON input"). No expone stack ni rutas; se anota como observación menor.
3. `PrismaService` real, `main.ts` y los comandos de `cli/` no se ejercitan en Jest (requieren BD real o proceso aparte); la capa E2E arranca la aplicación completa.
4. Los límites de peticiones son en memoria: no se prueba el comportamiento con varias instancias.
5. HU-01 CA-1/2 (relaciones del modelo) no tienen prueba automática propia.

## Capa E2E y UAT (Playwright)

### Alcance

Suite en `e2e/` (55 pruebas, 1 worker, orden determinista) que maneja **Google Chrome real** contra el Front (`localhost:3001`) y la API (`localhost:3000`) ya en marcha, con la base de datos real cargada. Cada criterio de aceptación del PDF tiene al menos una prueba con su código en el título. Se ejecuta con `npm run install:e2e` (una vez) y `npm run test:e2e`; detalles en `e2e/README.md`.

Reglas de la suite: un login por rol en el global setup (`storageState`), solo 2 logins por la interfaz, sesiones propias para las pruebas que rotan o revocan; los datos de prueba usan UPC `99999…` y se eliminan al terminar; los 109 productos cargados son de solo lectura y la última prueba comprueba que siguen siendo 109.

### Resultado de la verificación

| Corrida | Resultado | Duración |
|---|---|---|
| 1 | 55 de 55 correctas (2 son fallos esperados marcados con `test.fail`, ver hallazgos) | 32,9 s |
| 2 (detección de inestabilidad) | 55 de 55 correctas, sin pruebas inestables | 27,2 s |

Conteo final de productos: 109 después de cada corrida (verificado por la prueba `99-final` y por `X-Total-Count`).

### Criterio de aceptación -> prueba -> resultado

| Criterio | Prueba (archivo) | Resultado |
|---|---|---|
| HU-01 CA-1/CA-2 | Clasificación visible y subcategoría perteneciente a su categoría, para los 109 productos (`20`) | Correcta |
| HU-01 CA-6 / HU-03 CA-1 | Login válido de admin (UI, `10`) y de manager (global setup) y `/auth/me` con el rol (`90`) | Correcta |
| HU-01 CA-3/4/5 | Carga CLI: fuera del alcance de la UI; cubierta en integración y manualmente | No aplica a E2E |
| HU-02 CA-1 | Tabla con todos los productos, columnas y fechas ISO UTC (`20`) | Correcta |
| HU-02 CA-2 | Detalle con toda la información (`20`) | Correcta |
| HU-02 CA-3 | Id inexistente: mensaje claro con código de soporte en UI y 404 en GET/PATCH/DELETE (`20`) | Correcta |
| HU-02 CA-4 | Obligatorios y formato de UPC validados en Front sin enviar; API responde 400 por campo (`30`) | Correcta |
| HU-02 CA-5 | Aviso de UPC duplicado antes de enviar; API rechaza con 409 (`30`) | Correcta |
| HU-02 CA-6 / HU-E3 | Selects dependientes y limpieza al cambiar de categoría; API rechaza subcategoría ajena (`30`) | Correcta |
| HU-02 CA-7 | Crear con confirmación y listado actualizado; editar conserva alta y actualiza modificación y modificado por (`30`) | Correcta |
| HU-02 CA-8 | Confirmación de borrado; cancelar no borra; confirmar lo quita del listado y de la API (`30`) | Correcta |
| HU-02 CA-9 | **Desviación aprobada**: el Front no envía `token` en el body (cookies httpOnly) y la API rechaza un campo `token` con 400 (`30`) | Correcta (verifica la desviación) |
| HU-02 CA-10 | Error inesperado muestra mensaje y código de soporte (500 simulado por interceptación) y la API devuelve `correlationId` sin stack (`20`) | Correcta |
| HU-03 CA-2 | Credenciales inválidas: 401 con mensaje en español (genérico, desviación aprobada) (`10`) | Correcta |
| HU-03 CA-3 | Sin token o con token alterado, firma alterada, `alg: none` o basura: 401 por cookie y por Bearer (`50`) | Correcta |
| HU-03 CA-4 | Sesión persiste tras recargar; JWT en cookie httpOnly y no en localStorage/sessionStorage (`10`, `50`, `90`) | Correcta |
| HU-03 DoD (sin expirar) | Con el access token borrado, la recarga renueva la sesión sin volver al login (`90`) | Correcta |
| HU-03 CA-5 / HU-04 CA-4 | Manager recibe 403 en POST, PATCH y DELETE y los datos no cambian (`40`) | Correcta |
| HU-03 CA-6 | Logout vuelve al login; la API responde 401; el refresh token anterior queda revocado (`90`) | Correcta |
| HU-03 (UI sin sesión) | `/products` sin sesión o con cookies falsas redirige a `/login` (`10`) | Correcta |
| HU-04 CA-1/CA-2 | Manager ve listado y detalle (`40`) | Correcta |
| HU-04 CA-3 | Manager no ve Crear/Editar/Eliminar y `/products/new` y edición muestran aviso sin formulario (`40`) | Correcta |
| Roles admin (API) | Ciclo completo consultar, crear, editar y eliminar (`30`) | Correcta |
| Seguridad observable | Cabeceras de seguridad en Front y API; cookies httpOnly y SameSite=Strict; CSRF (403 sin `X-Requested-With`); XSS en descripción se muestra como texto (`50`) | Correcta |
| Usabilidad | Estados de carga (login y listado), mensajes visibles en español, teclado en el modal (Tab y Enter) (`10`, `20`, `30`) | Correcta |
| Usabilidad (defecto) | Foco entra al modal al abrirlo; Escape cierra el modal (`30`) | **Fallo esperado** (`test.fail`): defecto real |
| Integridad de datos | Tras la suite hay exactamente 109 productos y ninguno `99999…` (`99`) | Correcta |

### Evidencias

Capturas en `docs/evidencia-uat/` (8 PNG, ~600 KB): `01-login`, `02-listado-admin`, `03-listado-manager`, `04-formulario-errores`, `05-upc-duplicado`, `06-selects-dependientes`, `07-modal-borrado`, `08-detalle`. Se regeneran en cada corrida.

### Hallazgos

1. **Accesibilidad del modal de borrado** (`web/src/app/(app)/products/page.tsx`): al abrir el diálogo el foco se queda en el botón "Eliminar" de la fila (detrás del overlay) y la tecla Escape no lo cierra. Con `aria-modal="true"` se espera que el foco entre al diálogo y que Escape lo cierre. Las dos pruebas están como `test.fail`; cuando se corrija el defecto empezarán a fallar y habrá que quitar la marca.
2. Mensaje de login genérico ("Credenciales inválidas"): coincide con la desviación aprobada (no revela si el usuario existe), distinto de lo literal del PDF HU-03 CA-2.
3. Informativo: tras el logout, el access token anterior (JWT sin estado) puede seguir siendo válido hasta su expiración de 15 min; el refresh token sí queda revocado y se verifica. La prueba lo registra como anotación sin afirmarlo.
4. Incidente durante el desarrollo de la suite: una versión inicial de las pruebas "sin sesión" heredó el `storageState` del admin (el runner lo aplica también a `request.newContext()`) y eliminó un producto cargado (el primero del listado). Se restauró con `npm run load` (carga idempotente) con sus datos originales, pero **su id cambió** (de 1 a 130; el UPC y los demás campos son idénticos) y el contador de ids avanzó. Se corrigió fijando un estado vacío explícito en los contextos sin sesión, y las pruebas ya no usan ids de productos cargados en operaciones de escritura.

### Limitaciones

- Solo Chrome (no Firefox/WebKit); resolución de escritorio; no hay pruebas visuales de regresión ni de accesibilidad automatizadas (axe).
- El error 500 de HU-02 CA-10 se simula por interceptación de red: no hay forma segura de provocar uno real.
- No se prueba la expiración real del access token (15 min): se simula borrando la cookie `access_token`.
- No se prueba la carga CLI desde el navegador (HU-01 CA-3 a CA-5), cubierta en la capa de integración.
- La suite depende de datos reales (109 productos) y de que los servicios estén en marcha; no aísla la base de datos.
- Los límites de peticiones del login (10/min) pueden hacer esperar hasta 62 s a una corrida repetida de inmediato (el helper reintenta ante 429).
