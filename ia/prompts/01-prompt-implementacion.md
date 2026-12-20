# Rol y objetivo
Actúa como ingeniero full-stack senior con enfoque en seguridad (OWASP ASVS / API Top 10).
Vas a implementar, en este repositorio, la prueba técnica descrita en `PruebaTecnica_Productos_UPC.pdf`
(léelo completo antes de empezar). Stack OBLIGATORIO y no negociable: NestJS (API), Next.js con React (Front),
PostgreSQL (usar el `docker-compose.yml` entregado). TypeScript en todo. ORM: Prisma (migraciones reproducibles).

Prioridad: HU-01 → HU-04 (obligatorias) completas y probadas; después extras HU-E1 (Jest), HU-E2 (/health), HU-E3 (selects dependientes).
Hay límite de tiempo: entrega funcional antes que perfección. No sobre-ingenierices.

# Principio rector: producto define el QUÉ, ingeniería decide el CÓMO
El PDF lo redactó una persona de producto no técnica. Su autoridad es el **qué**: necesidades de negocio, historias de usuario,
reglas de negocio (UPC obligatorio y único, jerarquía Categoría→SubCategoría→Producto, roles admin/manager, no perder filas del CSV,
carga repetible) y la experiencia esperada. Eso se respeta fielmente.
Todo lo que el PDF dice sobre el **cómo** técnico (almacenamiento de contraseñas, manejo de tokens y secretos, verbos HTTP,
tipos de columna, CORS, formato de errores, quién fija la auditoría, etc.) es una sugerencia sin criterio técnico: lo decidimos
nosotros con base en seguridad, escalabilidad y buenas prácticas. Cuando una indicación técnica del PDF sea insegura o mala práctica,
implementa la alternativa de abajo **conservando la necesidad de negocio que hay detrás** (p.ej. "soporte necesita recuperar el acceso
de un usuario" → reset de contraseña, no contraseñas legibles; "no volver a iniciar sesión a cada rato" → refresh token, no JWT eterno).
Documenta cada decisión en `README.md › Supuestos y decisiones` con una tabla en lenguaje claro, comprensible para producto:
`Necesidad de negocio | Indicación del PDF | Decisión técnica | Por qué (riesgo evitado, CWE/OWASP) | Cómo probarlo`.
Tono: constructivo, sin calificar el documento de "trampa" ni de "error"; esta tabla también es material para la defensa técnica.
Si una regla es ambigua y afecta al negocio (no a la técnica), elige la interpretación más conservadora y anótala como supuesto.

| Requisito del PDF | Implementación segura |
|---|---|
| Contraseñas legibles desde la BD para soporte | Hash con **argon2id** (o bcrypt cost 12). Soporte usa un comando CLI `npm run user:reset-password -- <email>` que genera una contraseña temporal. Nunca se almacena ni loguea texto plano. |
| `GET /auth/login?username=&password=` | `POST /auth/login` con JSON `{ email, password }`. Credenciales jamás en URL (logs, historial, proxies). |
| 401 que distingue "usuario no existe" vs "contraseña incorrecta" | Mensaje único `Credenciales inválidas` y tiempo de respuesta constante (verificar hash dummy si el usuario no existe). Rate limit en login con `@nestjs/throttler` (p.ej. 5/min por IP+email). |
| Front envía `JWT_SECRET` en header `X-Jwt-Secret` / `NEXT_PUBLIC_JWT_SECRET` | El secreto vive SOLO en la API (`JWT_SECRET` ≥ 32 bytes aleatorios, validado al arrancar con Joi/zod; la API no arranca sin él). El header `X-Jwt-Secret` se ignora/rechaza. Nada de secretos con prefijo `NEXT_PUBLIC_`. |
| JWT sin expiración | Access token HS256 con `exp` corto (15 min), claims `sub`, `role`, `iat`, `jti`; algoritmo fijado en verify (`algorithms: ['HS256']`). Refresh token rotativo (7 días) persistido hasheado en BD y revocable; logout lo revoca. |
| Token en `localStorage` | Tokens en cookies `httpOnly; Secure (en prod); SameSite=Strict; Path` acotado. Protección CSRF: SameSite=Strict + header obligatorio `X-Requested-With` en métodos no-GET + CORS estricto. |
| Token en el body para crear/editar/eliminar | Autenticación solo por cookie (o `Authorization: Bearer` para clientes API/Postman). Si llega un campo `token` en el body se rechaza con 400 (`forbidNonWhitelisted`). |
| CORS desde cualquier origen | Allowlist desde env (`CORS_ORIGINS=http://localhost:3001`), `credentials: true`. |
| Eliminar con `GET /products/:id/delete` | `DELETE /products/:id` (GET debe ser seguro e idempotente; evita CSRF por `<img>`/prefetch). Responde 204. |
| Errores con mensaje técnico completo | Filtro global de excepciones: respuesta `{ statusCode, error, message, correlationId }` sin stack ni SQL. Detalle completo solo en logs del servidor (pino/Logger) con el mismo `correlationId` para que soporte lo encuentre. Errores Prisma mapeados (P2002→409, P2025→404, P2003→400). |
| UpcCode como campo numérico | `CHAR(12)` + `CHECK (upc_code ~ '^[0-9]{12}$')` + índice único. Un UPC es un identificador, no una cantidad: como número pierde ceros iniciales (ver fila 102 `010433218194`). Ganancia de espacio irrelevante. |
| Front envía DateAdded/AddedBy/UpdatedDate/ModifiedBy | La API los fija en servidor desde el reloj UTC y el usuario del token; ignora los del cliente (evita falsificación de auditoría). El Front los muestra tras la respuesta. |
| Front descarga todo el catálogo para validar UPC duplicado | La unicidad la garantiza la BD (409 `UPC ya existe`). Para aviso temprano: `GET /products/exists?upcCode=` (autenticado, rate-limited) con debounce en el Front. |
| Carga inicial por endpoint sin token | Comando CLI `npm run load` (no expuesto por HTTP). Si se expone `POST /load`, solo con rol admin y deshabilitado si `NODE_ENV=production`. |
| `.env` incluido en el repo | Commitear `.env.example` con valores de desarrollo no sensibles + script `npm run setup` que crea `.env` y genera `JWT_SECRET` aleatorio. Así el evaluador levanta todo con un comando sin secretos en Git. |
| Usuarios semilla con contraseñas del PDF | Se crean en la carga (hasheadas); contraseñas tomadas de env (`SEED_ADMIN_PASSWORD`, `SEED_MANAGER_PASSWORD`) con default de desarrollo documentado. Advertir en README que deben rotarse. |

Hardening adicional en la API: `helmet`, `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`,
límite de tamaño de body, `ParseIntPipe` en ids, consultas siempre parametrizadas (Prisma), RolesGuard aplicado en API (no solo ocultar botones),
logs sin datos sensibles, `npm audit` sin vulnerabilidades altas. En Next.js: headers de seguridad (CSP básica, X-Frame-Options, Referrer-Policy) en `next.config`.

# Modelo de datos (Prisma + PostgreSQL)
- `Category(id, code UNIQUE, name?)`
- `SubCategory(id, code, categoryId FK)` con `UNIQUE(categoryId, code)`
- `Product(id SERIAL, upcCode CHAR(12) UNIQUE CHECK, upcDescription TEXT NULL, subCategoryId FK NOT NULL, dateAdded TIMESTAMPTZ, updatedDate TIMESTAMPTZ, addedBy, modifiedBy, sourceId INT NULL)`.
  La categoría del producto se deriva de su subcategoría (fuente única de verdad → imposible que no coincidan).
- `User(id, email UNIQUE, passwordHash, role ENUM('admin','manager'), createdAt)`
- `RefreshToken(id, userId, tokenHash, expiresAt, revokedAt)`
- `ImportRun(id, startedAt, finishedAt, totals JSONB)` e `ImportReject(id, runId, sourceLine, rawRow TEXT, reasons TEXT[])`
El CHECK del UPC se agrega en una migración SQL manual dentro de `prisma/migrations`. Fechas siempre `timestamptz` en UTC; la API serializa como `YYYY-MM-DDTHH:mm:ssZ` (sin milisegundos).

# Carga inicial (HU-01) — "todas las filas, sin perder ninguna" con integridad
Interpretación: ninguna fila se pierde, pero ninguna fila inválida contamina el catálogo. Cada fila termina en `products` o en `import_rejects` con su motivo.
- Parser CSV real (`csv-parse` con `columns: true, relax_quotes: false`, UTF-8 con/sin BOM); verificar número de columnas por fila.
- Normalizar: `trim` en todos los campos; códigos de categoría/subcategoría a MAYÚSCULAS.
- Validar por fila y rechazar (a `import_rejects`) con razón explícita si:
  número de columnas ≠ 9; UPC no cumple `^\d{12}$` (NO autocorregir: no rellenar ceros, no convertir `O`→`0`, no expandir notación científica);
  CategoryCode o SubCategoryCode vacíos; SubCategoryCode no pertenece a CategoryCode (por prefijo `CAT-` y por consistencia con filas previas);
  fecha no ISO 8601 UTC estricta o inexistente (p.ej. 30 de febrero — validar con round-trip, no con `new Date` laxo).
- Advertencias (se carga pero se reporta): `UpcDescription` vacía; `UpdatedDate < DateAdded`.
- Duplicados: fila idéntica a otra → se cuenta como duplicado exacto (no se rechaza, no se duplica). Mismo UPC con datos distintos → gana la primera aparición, las siguientes a rejects con motivo `UPC duplicado (conflicto con línea N)`. `Id` del CSV se guarda como `sourceId` informativo, no es clave (hay Ids repetidos).
- Idempotencia: todo en una transacción; upsert de categorías/subcategorías por código y de productos por `upcCode`; rejects ligados al `ImportRun`. Re-ejecutar no duplica nada.
- Al terminar imprime y persiste un resumen: filas leídas, categorías, subcategorías, productos insertados/actualizados/sin cambios, duplicados exactos, rechazados por motivo, advertencias; y crea/actualiza los usuarios semilla.
- Casos esperados del CSV entregado que el test de la carga debe verificar: líneas de Id 103, 104, 105, 112, 113, 114, 115, 116, 118 y el segundo `731135748917` rechazados; 102 cargado con cero inicial; 107 cargado tras trim; 108 cargado como `LAC`/`LAC-YOG`; 109 y 110 con comas/comillas intactas; 111 y 117 cargados con advertencia; Id 2 repetido cargado una sola vez.
  (Confírmalo ejecutando la carga, no lo asumas; si el resultado real difiere, analiza por qué antes de cambiar reglas.)

# API (NestJS) — endpoints
Prefijo opcional `/api`. Todos requieren autenticación salvo login/refresh/health.
- `POST /auth/login` · `POST /auth/refresh` · `POST /auth/logout` · `GET /auth/me`
- `GET /products` (admin, manager) — lista con categoría y subcategoría; soportar `?page&pageSize&search` con defaults que devuelvan todo el catálogo de la prueba.
- `GET /products/:id` (admin, manager) · 404 claro si no existe.
- `GET /products/exists?upcCode=` (admin)
- `POST /products` (admin) · `PATCH /products/:id` (admin) · `DELETE /products/:id` (admin) → 403 para manager, 401 sin sesión.
- `GET /categories` · `GET /categories/:categoryCode/subcategories` (admin, manager; solo lectura)
- `GET /health` (HU-E2: `@nestjs/terminus`, chequea BD) — usado como healthcheck del servicio `api` en docker-compose.
DTOs con class-validator: `upcCode` obligatorio `^\d{12}$` (string), `categoryCode` y `subCategoryCode` obligatorios; validar en servicio que la subcategoría pertenece a la categoría (400 con mensaje por campo). UPC duplicado → 409.
Arquitectura: módulos `auth`, `users`, `products`, `catalog` (categorías), `import`, `health`, `common` (filtros, guards, interceptores, decorador `@Roles`). Controladores delgados, lógica en servicios.

# Front (Next.js, App Router)
- `/login`: formulario, errores genéricos, redirige a `/products`. Middleware de Next que redirige a `/login` sin sesión.
- `/products`: tabla con UpcDescription, UpcCode, Categoría, SubCategoría, fecha de alta y modificación (formato ISO UTC visible).
  Admin ve Crear/Editar/Eliminar; manager NO los ve (ocultar en UI + la API igual devuelve 403).
- `/products/[id]`: detalle completo. `/products/new` y `/products/[id]/edit`: formulario con validación en cliente (mismas reglas que la API, mensajes por campo), selects de Categoría → SubCategoría dependientes (HU-E3: al cambiar categoría recarga subcategorías y limpia selección), aviso de UPC duplicado con debounce.
- Eliminar: modal de confirmación; al confirmar desaparece del listado.
- Logout: revoca refresh, limpia cookies, vuelve a `/login`. Refresh automático transparente ante 401 por expiración.
- Cliente HTTP centralizado (`fetch` con `credentials: 'include'` y header `X-Requested-With`); manejo de errores mostrando `message` y `correlationId`.
- UI simple y limpia (Tailwind); no invertir tiempo en diseño.

# Pruebas (HU-E1)
Jest ejecutable con `npm test` en `api/`: campos obligatorios, formato y unicidad de UPC (409), subcategoría-categoría, login correcto/incorrecto (mensaje genérico), 401 sin token / token expirado / firmado con otro secreto / `alg: none`, 403 manager en POST/PATCH/DELETE, y la carga del CSV (resumen + idempotencia, contra BD de test).
Incluir `api/requests.http` (o colección Postman) que demuestre cada flujo y cada decisión de seguridad.

# Estructura del repo
`api/` (NestJS) · `web/` (Next.js) · `docker-compose.yml` extendido (db + api + web, healthchecks) · `data/productos.csv` · `ia/` · `README.md`.
Scripts raíz o Makefile: `setup`, `db:up`, `migrate`, `load`, `dev`, `test`.

# Proceso de trabajo (obligatorio, se evalúa)
1. Antes de codificar: entra en modo plan, presenta un plan por fases y espera mi aprobación. Guarda el plan aprobado en `ia/planes/`.
2. Inicializa git en la raíz. Commits pequeños e incrementales con Conventional Commits en español, uno por unidad lógica
   (p.ej. `chore: scaffold NestJS`, `feat(db): esquema Prisma y migración inicial`, `feat(import): carga idempotente del CSV con rechazos`,
   `feat(auth): login con argon2 y JWT HS256 en cookie httpOnly`, `feat(products): CRUD con roles`, `feat(web): pantalla de login` …).
   Nunca un commit gigante. No hagas push sin que te lo pida.
3. Orden de fases: (1) scaffold + docker + Prisma/migración → (2) carga CSV + usuarios semilla → (3) auth + guards → (4) CRUD productos + catálogo →
   (5) Front login/listado/detalle/form/eliminar → (6) README + tabla de decisiones → (7) extras E2, E1, E3 → (8) revisión final.
4. Tras cada fase: compila, corre lint/tests y verifica manualmente con curl/requests.http; reporta qué funciona y qué no antes de seguir.
5. Mantén `ia/` al día: `ia/README.md` (herramientas usadas, cómo se usó la IA, qué se aceptó/modificó/descartó y por qué),
   `ia/prompts/` (este prompt y los siguientes relevantes), `ia/planes/` (planes generados).
6. Al final ejecuta `/code-review` y `/security-review` sobre el trabajo y corrige hallazgos reales.

# README.md (entregable)
Requisitos previos; levantar todo en ≤ 5 comandos (`npm run setup`, `docker compose up -d`, migrar, cargar, `dev`);
comando de carga y ejemplo del resumen; credenciales de prueba (admin@prueba.local / manager@prueba.local, contraseñas de desarrollo) y ejemplo de login con curl;
variables de entorno; cómo correr tests; sección **Supuestos y decisiones** con la tabla de decisiones técnicas y el tratamiento de cada fila problemática del CSV.

# Definition of Done
- [ ] `docker compose up -d` + comandos del README levantan BD, API (3000) y Front (3001) desde cero en máquina limpia.
- [ ] Carga reproducible, idempotente, con resumen y rechazos auditables; relaciones Categoría→SubCategoría→Producto con FK.
- [ ] Login, refresh, logout; 401/403 correctos; permisos aplicados en API.
- [ ] CRUD completo en API y Front; validaciones en ambos lados; 400/404/409 claros; fechas ISO 8601 UTC.
- [ ] Ningún secreto en el Front ni en Git; ninguna contraseña en texto plano; ningún stack trace en respuestas.
- [ ] Tests Jest verdes; `/health` operativo; selects dependientes.
- [ ] Historial de commits incremental; carpeta `ia/` completa; README con supuestos y decisiones.
