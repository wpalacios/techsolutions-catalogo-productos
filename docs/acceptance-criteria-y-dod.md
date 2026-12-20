# Análisis de criterios de aceptación y Definition of Done

Fecha del análisis: 19-dic-2026, ~21:50 (hora de El Salvador). Alcance: HU-01 a HU-04, extras HU-E1 a HU-E3, sección 9 (endpoints), sección 10 (entregables) y sección 11 (evaluación) de `PruebaTecnica_Productos_UPC.pdf`.

## 1. Metodología y leyenda

Qué se hizo para este análisis:

- Se leyó el PDF completo, el README (tabla "Supuestos y decisiones"), `ia/`, `docs/`, el código de `api/src`, `web/src`, y las pruebas de `api/` y `e2e/`.
- Se ejecutó `npm test` en la raíz: **15 suites, 227 pruebas, todas en verde** (7,6 s).
- Se consultó la API en ejecución con curl (datos temporales con UPC `999970000001`, eliminados al terminar; ver sección 4).
- Se revisó `git log`, `git status` y `git ls-files`.
- **No se volvieron a ejecutar** las 55 pruebas Playwright en esta tarea: su resultado (55 de 55, dos corridas) se toma del informe de la fase E2E y de `docs/piramide-de-pruebas.md`. Donde se cita E2E como evidencia, es evidencia "leída", no ejecutada por este análisis.

| Estado | Significado |
|---|---|
| Cumple | El criterio se cumple tal como lo pide el PDF, con evidencia ejecutada o leída |
| Cumple con desviación aprobada (D-n) | Se reinterpreta por seguridad; se cubre la intención de negocio. D-n remite a la fila de la tabla "Supuestos y decisiones" del README (tabla 1) o a la sección "Otros supuestos" |
| No cumple | El criterio no se cumple |
| No verificado | No se pudo comprobar en esta sesión |

Desviaciones aprobadas (fila de la tabla del README, en orden): D-1 contraseña con hash argon2id; D-2 login por POST; D-3 mensaje de login genérico y límites de intentos; D-4 access token de 15 min + refresh rotativo y secreto solo en la API; D-5 cookies httpOnly en vez de localStorage/token en el body; D-6 CORS con lista blanca y proxy `/api`; D-7 `DELETE` en vez de `GET .../delete`; D-8 `correlationId` en vez del detalle técnico; D-9 UPC `CHAR(12)` en vez de numérico; D-10 auditoría fijada por el servidor; D-11 endpoint `exists` en vez de descargar el catálogo; D-12 carga por CLI sin endpoint; D-13 `.env` generado y no versionado. D-14 es el supuesto sobre filas inválidas del CSV (sección "Cómo se trata cada fila" del README); está marcado en el README como "a validar con producto".

## 2. Criterios de aceptación por historia

Abreviaturas de evidencia: `INT` = `api/src/integration.spec.ts`; `UNIT` = suites unitarias en `api/src`; `E2E-nn` = `e2e/tests/nn-*.spec.ts` (Playwright, Chrome real); `curl` = comprobado en esta tarea contra la API en `localhost:3000`.

### HU-01 · Estructura del catálogo y carga inicial

| CA | Estado | Evidencia | Notas |
|---|---|---|---|
| 1. Categoría -> subcategorías -> productos | Cumple | `prisma/schema.prisma` (relaciones 1-N); `curl GET /categories` y `/categories/LAC/subcategories` devuelven 5 categorías y 3 subcategorías; E2E-20 comprueba la jerarquía de los 109 productos | No hay prueba unitaria propia de la relación (lo garantiza el esquema); hueco declarado |
| 2. Un producto pertenece a una sola subcategoría | Cumple | Esquema (FK única); regla de pertenencia en `products.spec.ts` e `INT` (400 si la subcategoría es ajena) | |
| 3. Se cargan todas las filas tal como vienen | Cumple con desviación aprobada (D-14, **pendiente de validación de producto**) | `csv-import.spec.ts`, `import.service.spec.ts`; README: 120 filas leídas, 109 productos, 1 duplicado exacto, 10 rechazadas con motivo en `import_rejects`, 2 advertencias | Es la desviación más delicada: el PDF dice "todas las filas tal como vienen" y aquí 10 filas se rechazan. Ninguna se pierde en silencio, pero **no están en el catálogo**. Un evaluador literal puede considerarlo incumplimiento. Ver sección 6 |
| 4. Resumen con cantidades | Cumple | `import.service.spec.ts` (resumen y rechazos persistidos); el README muestra la salida de `npm run load` | No se re-ejecutó la carga en esta tarea (el catálogo real ya estaba cargado) |
| 5. Segunda ejecución sin duplicar | Cumple | `import.service.spec.ts` (re-ejecución idempotente); evidencia de las fases anteriores: segunda carga con 0 insertados y 109 ya existentes (docs/contenedores.md) | Un UPC existente no se sobrescribe (decisión documentada) |
| 6. Existen admin y manager | Cumple con desviación aprobada (D-1, D-13) | `users.service.spec.ts`; `curl` login de ambos usuarios con las credenciales del PDF: 200 | Los usuarios existen con las contraseñas del PDF, pero guardadas con argon2id; las contraseñas semilla salen de variables de entorno |

**DoD de HU-01**

| Elemento | Estado | Evidencia |
|---|---|---|
| Modelo reproducible en PostgreSQL (migraciones) | Cumple | `api/prisma/migrations/` (2 migraciones: init y CHECK del UPC); el camino desde cero en una BD nueva aplicó ambas (verificación de la fase de contenedores) |
| Carga con un comando documentado en el README | Cumple con desviación aprobada (D-12) | `npm run load` documentado en el README; comando de consola en vez de endpoint |
| Relaciones Categoría -> SubCategoría -> Producto respetadas en BD | Cumple | Esquema Prisma y FKs; `curl` y E2E-20 |
| Docker compose entregado para PostgreSQL | Cumple | `docker-compose.yml` (servicio `db` intacto; ver modificaciones sin versionar en 3.2) |
| UpcCode como campo numérico | Cumple con desviación aprobada (D-9) | `CHAR(12)` con `CHECK`; el CSV trae el UPC `010433218194` con cero inicial, que un entero perdería |

### HU-02 · Gestión de productos (CRUD)

| CA | Estado | Evidencia | Notas |
|---|---|---|---|
| 1. Tabla con todos los productos y sus columnas | Cumple | `curl GET /products`: 109 elementos, cabecera `X-Total-Count: 109`, campos `upcCode, upcDescription, categoryCode, subCategoryCode, dateAdded, updatedDate, addedBy, modifiedBy`; E2E-20 (tabla, columnas, fechas ISO UTC); `INT` | Sin parámetros devuelve todo el catálogo; la paginación es opcional |
| 2. Detalle con toda la información | Cumple | E2E-20; `INT` | |
| 3. Id inexistente da 404 con mensaje claro | Cumple | `INT` (404 en GET/PATCH/DELETE, id fuera de rango, id no numérico 400); `curl GET /products/158` tras borrarlo: 404; E2E-20 (mensaje en UI con código de soporte) | |
| 4. Obligatorios: upcCode, categoryCode, subCategoryCode (Front y API 400) | Cumple | `curl POST /products` con `{}`: 400 con un mensaje por campo; `products.spec.ts`, `INT`; E2E-30 valida en el Front sin enviar | |
| 5. UPC repetido: no se guarda, se informa; el Front avisa rápido | Cumple con desviación aprobada (D-11) | `curl` POST con UPC repetido: 409 "El UPC ya existe en el catálogo"; `curl GET /products/exists?upcCode=...`: `{"exists":true}`; E2E-30 (aviso antes de enviar) | El Front no descarga todo el catálogo: usa `exists`. La garantía real es el índice único |
| 6. Selects de categoría y subcategoría; la subcategoría pertenece a la categoría | Cumple | `INT` (400 si no pertenece); E2E-30 (selects dependientes) | |
| 7. El formulario envía DateAdded, AddedBy, UpdatedDate, ModifiedBy; confirmación con listado actualizado | Cumple con desviación aprobada (D-10) | `curl POST`: la respuesta trae `dateAdded`, `updatedDate` en UTC ISO 8601 y `addedBy`/`modifiedBy` = usuario del token; `INT`: enviar esos campos da 400; E2E-30 (confirmación y listado actualizado) | El cliente no puede falsear quién y cuándo. La intención de negocio (que queden registrados y se vean en pantalla) se cumple |
| 8. Pedir confirmación y al confirmar desaparece | Cumple | E2E-30 (cancelar no borra; confirmar lo quita del listado y de la API) | El modal de borrado tiene un defecto de accesibilidad (foco y Escape), ver sección 6 |
| 9. El token va en el body (campo `token`) | Cumple con desviación aprobada (D-5) | `INT` (`token` en el body responde 400); E2E-30 (el Front no lo envía) | El token viaja en cookie httpOnly o en `Authorization: Bearer`. Se cubre el fin (autenticar cada escritura) sin exponer el token al JS ni al cuerpo |
| 10. Error inesperado con mensaje técnico completo | Cumple con desviación aprobada (D-8) | `all-exceptions.filter.spec.ts`; `INT` (500 genérico con `correlationId`, sin stack); E2E-20 (500 simulado por interceptación de red) | El detalle técnico queda en los logs del servidor, enlazado por `correlationId`. No se provocó un 500 real (no hay forma segura) |

**DoD de HU-02**

| Elemento | Estado | Evidencia |
|---|---|---|
| Endpoints REST protegidos por autenticación y roles | Cumple | Matriz de roles en `INT`; `curl`: sin token 401, manager 403 |
| Listado, formulario (crear/editar) y eliminación en el Front | Cumple | E2E-20 y E2E-30; capturas en `docs/evidencia-uat/` (8 PNG, existen; no se revisaron visualmente en esta tarea) |
| Fechas en UTC ISO 8601 | Cumple | `curl`: `"dateAdded":"2026-12-20T03:51:32Z"`; `INT` |

### HU-03 · Autenticación

| CA | Estado | Evidencia | Notas |
|---|---|---|---|
| 1. Login válido devuelve `{ accessToken }` HS256 con rol, usando el secreto del Front (`X-Jwt-Secret`) | Cumple con desviación aprobada (D-2, D-4, D-5) | `curl POST /auth/login`: 200 con `accessToken` y `user.role`; `curl GET /auth/login?username=..`: 404 (el contrato literal no existe); `auth.service.spec.ts`, `INT` (JWT HS256, cookies httpOnly) | El secreto lo conoce solo la API; el header `X-Jwt-Secret` se ignora. Se conserva la intención: token firmado HS256 con rol |
| 2. Credenciales inválidas: 401 que indica si falla usuario o contraseña | Cumple con desviación aprobada (D-3) | `INT` (usuario inexistente y contraseña errónea dan el mismo 401 genérico); E2E-10 | **El texto literal no se cumple**: no se distingue el motivo (evita enumerar usuarios). La necesidad de "saber qué corregir" queda cubierta de forma limitada (el usuario sabe que debe revisar ambos datos) |
| 3. Sin token o inválido: 401 | Cumple | `curl GET /products` sin token: 401; `guards.spec.ts`, `INT` (token basura, `alg:none`, firma alterada); E2E-50 | |
| 4. Token en localStorage; el Front envía token y `X-Jwt-Secret` en cada petición | Cumple con desviación aprobada (D-4, D-5) | E2E-10/50/90: la sesión persiste al recargar, el JWT está en cookie httpOnly y no en localStorage/sessionStorage | La sesión se mantiene entre recargas (la intención). No se envía el secreto desde el Front |
| 5. Manager que intenta escribir: 403 | Cumple | `curl` manager POST y DELETE: 403; `guards.spec.ts`, `INT`; E2E-40 | |
| 6. Cerrar sesión: se descarta el token y se vuelve al login | Cumple | `INT` (logout 204, refresh revocado, cookies borradas); E2E-90 (vuelve al login, refresh anterior revocado) | El access token ya emitido puede seguir siendo válido hasta 15 min tras el logout (documentado en el README) |

**DoD de HU-03**

| Elemento | Estado | Evidencia |
|---|---|---|
| Endpoint de login funcionando con la URL indicada | Cumple con desviación aprobada (D-2) | `POST /auth/login` (la URL con GET no existe: 404) |
| El token no expira | Cumple con desviación aprobada (D-4) | Access token de 15 min + refresh de 7 días rotativo; E2E-90: con el access token borrado, la recarga renueva la sesión sin volver al login. No se verificó la expiración real a los 15 min (se simuló) |
| Pantalla de login y logout en el Front | Cumple | E2E-10, E2E-90 |
| La API acepta peticiones de cualquier origen | Cumple con desviación aprobada (D-6) | `curl` con `Origin` ajeno: la respuesta no incluye `Access-Control-Allow-Origin`; solo el origen de la lista blanca puede leer |

### HU-04 · Consulta de productos (rol manager)

| CA | Estado | Evidencia |
|---|---|---|
| 1. Listado para manager | Cumple | matriz de roles en `INT` (manager 200 en el listado); E2E-40. Con `curl` solo se comprobó que el token de manager consulta `/categories/LAC/subcategories` (200) |
| 2. Detalle para manager | Cumple | `INT`; E2E-40 |
| 3. Sin opciones de crear, editar ni eliminar | Cumple | E2E-40 (no se ven los botones; `/products/new` y la edición muestran aviso sin formulario); código: `isAdmin &&` en `web/src/app/(app)/products/page.tsx` |
| 4. Manager que escribe directo en la API: 403 | Cumple | `curl` POST y DELETE con token de manager: 403; `INT` (403 y la BD no se modifica); E2E-40 |

**DoD de HU-04**: pantallas de listado y detalle con rol manager: Cumple (E2E-40). Permisos aplicados en la API y no solo en el Front: Cumple (`curl` y `INT`).

### Extras

| Extra | Criterio | Estado | Evidencia | Notas |
|---|---|---|---|---|
| HU-E1 | Pruebas Jest con un comando documentado | Cumple | `npm test`: 15 suites, 227 pruebas, en verde; comando en el README | El README solo dice "Jest: carga del CSV, validaciones, login/token, roles y CSRF" (cifra desactualizada, ver 6) |
| HU-E1 | Cubren obligatorios, UPC único, login y permisos por rol | Cumple | `products.spec.ts`, `auth.service.spec.ts`, `guards.spec.ts`, matriz de roles en `INT`; cobertura de líneas 97,66 % (medida en la fase de pirámide) y 3 mutaciones manuales detectadas | |
| HU-E2 | `/health` reporta estado de la API y de la BD | Cumple (200) / **No cumple** (BD caída) | `curl GET /health`: 200 con `api: up` y `database: up`. Con la BD caída responde 503, pero el cuerpo **no** indica `database: "down"` | Defecto real registrado con `it.failing` en `INT`: `AllExceptionsFilter` descarta el objeto del `HealthController`. El código 503 sí es correcto |
| HU-E2 | Usado como healthcheck en docker-compose | Cumple, **sin versionar** | Servicio `api` en `docker-compose.yml` con healthcheck sobre `/health`, verificado contra ejecución (API "running (healthy)", camino desde cero) según `docs/contenedores.md` | Los cambios de compose, `api/Dockerfile` y `.dockerignore` están en el árbol de trabajo, no en un commit (ver 3.2) |
| HU-E3 | Al cambiar la categoría se recargan las subcategorías y se limpia la selección | Cumple | E2E-30 (selects dependientes y limpieza); `catalog.controller.spec.ts` | |

## 3. Definition of Done

### 3.1 DoD de cada historia

Ver las tablas "DoD de HU-0n" de la sección 2. Resumen: HU-01 a HU-04 cumplen su DoD, con las desviaciones D-2, D-4, D-6, D-9 y D-12 en los puntos indicados.

### 3.2 DoD global (sección 3 y 10 del PDF)

| Elemento | Estado | Evidencia |
|---|---|---|
| Stack: NestJS, Next.js, PostgreSQL con el compose entregado | Cumple | `api/` (NestJS + Prisma), `web/` (Next.js App Router), `docker-compose.yml` con PostgreSQL 16 |
| Historial de commits incremental, con mensajes claros | Cumple (con reservas) | `git log`: 12 commits con Conventional Commits (`feat(db)`, `feat(import)`, `feat(auth)`, `feat(products)`, `feat(web)`, `fix`, `docs`, `chore`), entre las 21:00 y las 21:27 (hora de El Salvador) de un mismo día. Es incremental, pero está concentrado en poco tiempo. **El trabajo de esta sesión no está en ningún commit** (ver abajo) |
| Carpeta `ia/` con README, `prompts/` y `planes/` | Cumple, con huecos | `ia/README.md` (herramientas, cómo se usó, qué se aceptó/modificó/descartó), `ia/prompts/01-prompt-implementacion.md`, `ia/planes/00-analisis-requerimientos.md`. Hueco: un solo prompt y un solo plan; no hay extractos de conversaciones; el README de `ia/` no menciona la pirámide de pruebas, el E2E, los contenedores ni este análisis, y su sección "Pospuesto" de contenedores y la cifra de "52 pruebas" quedaron desactualizadas |
| README con pasos para BD, API y Front | Cumple | README "Levantar el proyecto (desde cero)" |
| README: cómo ejecutar la carga | Cumple | `npm run load` |
| README: variables de entorno | Cumple | Tabla de variables |
| README: **`.env` incluido en el repositorio** | **No cumple** (desviación D-13, **pendiente de decisión del usuario**) | `git ls-files` no contiene `.env`; `.gitignore` lo excluye; `.env.example` existe pero está **sin versionar** (`??` en `git status`). `npm run setup` genera el `.env` con un `JWT_SECRET` aleatorio |
| README: credenciales de prueba y ejemplo de login | Cumple | Tabla de credenciales y ejemplo con curl (POST) |
| README: sección "Supuestos y decisiones" | Cumple | Tabla de 13 filas más "Otros supuestos" |
| Repositorio público (GitHub/GitLab/Bitbucket) | No verificado | La URL de `origin` responde HTTP 200 sin autenticación. `git rev-parse` muestra que la referencia local `origin/main` está en `1f09585`, dos commits detrás de `HEAD` (`459bb15`); es una referencia local que puede estar desactualizada, no se hizo `git fetch` ni `git push` |
| Extras HU-E1 a HU-E3 | Cumple, con el defecto de `/health` | Sección 2 |

Estado del árbol de trabajo (`git status --short`): modificados `.gitignore`, `api/package.json`, `api/test/setup-env.ts`, `docker-compose.yml`, `package.json`; sin versionar `.env.example`, `api/.dockerignore`, `api/Dockerfile`, 11 archivos de prueba/soporte en `api/`, `docs/` y `e2e/`. Todo el trabajo de pirámide, E2E, contenedores y análisis **no existe aún en el historial**. La hora local al momento de este análisis era 21:51 (hora de El Salvador); el PDF dice que los commits posteriores a las 22:00 no se consideran.

## 4. Sección 9 del PDF contra los endpoints reales

| PDF | Real | Estado | Comprobación |
|---|---|---|---|
| `GET /auth/login?username=&password=` | `POST /auth/login` (body JSON `{email, password}`) | Cumple con desviación aprobada (D-2) | `curl`: POST 200; GET con query: 404 |
| `GET /products` | `GET /products` (+ `?search&page&pageSize`) | Cumple | `curl`: 200, 109 elementos; sin token 401 |
| `GET /products/:id` | `GET /products/:id` | Cumple | `INT`; 404 tras borrar |
| `POST /products` | `POST /products` (admin) | Cumple | `curl`: crea el producto y devuelve la auditoría; manager 403 |
| `PUT / PATCH /products/:id` | `PATCH /products/:id` (admin) | Cumple | `INT`, E2E-30. En `curl`, un PATCH con solo un campo respondió 400: la edición exige los tres campos obligatorios (coherente con "obligatorios al crear y editar") |
| `GET /products/:id/delete` | `DELETE /products/:id` (admin) | Cumple con desviación aprobada (D-7) | `curl`: manager 403, admin 204, luego 404 |
| `GET /categories` | `GET /categories` | Cumple | `curl`: 5 categorías |
| `GET /categories/:categoryCode/subcategories` | igual | Cumple | `curl`: 3 subcategorías de `LAC` |
| `POST /load` (solo si se implementa como endpoint) | No existe; carga por CLI `npm run load` | Cumple con desviación aprobada (D-12) | `curl POST /load`: 404. El PDF lo hace opcional ("solo si la implementas como endpoint") |
| Header `X-Jwt-Secret` en todas las peticiones | Ignorado | Cumple con desviación aprobada (D-4) | |
| Token en el body de crear/editar/eliminar | Cookie httpOnly o `Authorization: Bearer` | Cumple con desviación aprobada (D-5) | `INT` |
| `GET /health` (HU-E2) | `GET /health` | Cumple (con el defecto del 503) | `curl`: 200 |
| (adicionales) | `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `GET /products/exists` | Extras documentados en el README | `INT` |

Datos de prueba de esta tarea: se creó un producto con UPC `999970000001` y se eliminó (204). Al terminar, el catálogo volvió a tener 109 productos (verificado por `X-Total-Count`). Durante la verificación se observó brevemente un total de 110, que desapareció en una consulta posterior; coincide con datos temporales de otro proceso concurrente y no con datos de esta tarea (se comprobó que no quedaba ningún UPC `9999…`).

## 5. Autoevaluación con los pesos de la sección 11

Se evalúa lo que existe **hoy** en el repositorio y se señala qué depende de que el trabajo se confirme en commits.

| Criterio (peso) | Nota estimada | Justificación |
|---|---|---|
| Funcionalidad obligatoria: carga, CRUD, login JWT, Front (30) | 26 | Todo funciona y se verificó (curl, 227 pruebas, 55 pruebas E2E leídas). Se resta por: 10 filas del CSV no están en el catálogo (HU-01 CA-3 literal), login por POST, token en cookie, mensaje de login genérico y borrado por DELETE. Un evaluador que compare el contrato literal puede restar más |
| Historial de commits y claridad (15) | 12 | Conventional Commits claros e incrementales, pero 12 commits en 27 minutos, y todo lo posterior a `459bb15` sin confirmar |
| Uso de IA documentado en `ia/` (15) | 11 | Hay README, un prompt, un plan y una buena tabla de aceptado/modificado/descartado y de qué se verificó. Falta más extracto de conversaciones, y el README de `ia/` está desactualizado |
| Calidad de código y arquitectura (15) | 13 | Módulos NestJS separados, controladores delgados, DTO y validación, Prisma, 97,66 % de cobertura de líneas, mutaciones comprobadas. Defecto de `/health`, modal de borrado sin foco ni Escape |
| Validaciones y manejo de errores (10) | 9 | Un mensaje por campo, 400/401/403/404/409/413/429, `correlationId`. Resta: JSON malformado conserva el texto del parser y el 503 de `/health` sin cuerpo útil |
| README y facilidad para levantar (5) | 3 | Pasos claros con `npm run setup`. Pero el PDF pide el `.env` en el repositorio y no está; el README no menciona la API en Docker (y afirma que los contenedores no están en el compose); el apartado de pruebas está desactualizado |
| Extras HU-E1 a HU-E3 (10) | 8 | E1 y E3 completos; E2 con el defecto del 503 y el healthcheck sin versionar |
| **Total** | **82 / 100** | Rango razonable 76-88 según cómo lea el evaluador las desviaciones y si se versiona el trabajo pendiente |

Esta nota no es un dato medido: es una estimación. No se contabiliza nada que no esté ejecutado o leído.

## 6. Brechas, riesgos y decisiones pendientes

**Decisiones pendientes del usuario**

1. **`.env` en el repositorio.** El PDF lo pide para que el evaluador levante todo sin configurar. Hoy no está versionado y `.env.example` tampoco (sin commit). Opciones: (a) mantener `npm run setup` (más seguro; el evaluador ejecuta un paso más); (b) versionar un `.env` con valores solo de desarrollo y un `JWT_SECRET` de prueba, aceptando el riesgo y declarándolo. No se ha decidido; no se declara cumplido.
2. **Filas inválidas del CSV (D-14).** Confirmar con producto si las 10 filas rechazadas deben cargarse. Es el punto con mayor riesgo frente a la lectura literal de HU-01 CA-3.
3. **Qué entra en el commit final y cuándo.** Todo el trabajo de esta sesión está sin commit y sin push; el plazo del PDF es las 22:00 (hora de El Salvador).

**Brechas confirmadas**

- `/health` con la BD caída no indica `database: "down"` (HU-E2).
- Modal de borrado: el foco no entra al diálogo y Escape no lo cierra (accesibilidad). Pruebas E2E marcadas `test.fail`.
- Documentación desactualizada: README (afirma que los contenedores no están en el compose; apartado de pruebas), `ia/README.md` ("52 pruebas", contenedores "pospuestos"). Se corrigen al integrar el trabajo pendiente.
- Mensaje de login: no cumple el texto literal de HU-03 CA-2 (por diseño).
- HU-01 CA-1/CA-2 sin prueba automática propia.
- Un incidente durante el desarrollo de la suite E2E borró el producto de id 1 y se restauró con id 130 (el UPC y los demás datos son los originales). Si alguien depende del id, cambió. Documentado en `docs/piramide-de-pruebas.md`.

**Riesgos**

- Una lectura literal del PDF penalizará las desviaciones aunque estén justificadas; la mitigación es la tabla del README y la defensa oral.
- Límites de login en memoria (una sola instancia); el access token no se revoca hasta 15 min.
- `npm audit` con vulnerabilidades altas en herramientas de compilación (aceptado en el README).
- Dos contenedores en el mismo puerto: el compose con `api` no debe usarse con la API local a la vez en el 3000 (usar `API_PORT`).
- Imagen de la API no escaneada; migraciones en cada arranque del contenedor.

**No verificado en esta tarea**

- Que el repositorio remoto sea público (solo HTTP 200 a la URL) y qué commits tiene.
- Ejecución de las 55 pruebas E2E (resultado tomado de la fase anterior).
- Firefox y WebKit; la expiración real de 15 min; las capturas de `docs/evidencia-uat/` no se miraron.
- Un error 500 real y el comportamiento con varias instancias.

## 7. Matriz de trazabilidad criterio -> prueba

| Criterio | Unitaria / integración (Jest) | E2E / UAT (Playwright) | Manual (`curl`) |
|---|---|---|---|
| HU-01 CA-1/2 | (sin prueba propia) | E2E-20 | `/categories`, `/categories/LAC/subcategories` |
| HU-01 CA-3/4 | `csv-import.spec.ts`, `import.service.spec.ts` | No aplica (CLI) | |
| HU-01 CA-5 | `import.service.spec.ts` | No aplica | |
| HU-01 CA-6 | `users.service.spec.ts` | E2E-10 (login de ambos roles) | login admin y manager |
| HU-02 CA-1 | `INT` (listado, fechas ISO, `X-Total-Count`) | E2E-20 | `GET /products` |
| HU-02 CA-2 | `INT` | E2E-20 | |
| HU-02 CA-3 | `common.spec.ts`, `products.spec.ts`, `INT` | E2E-20 | GET tras borrar: 404 |
| HU-02 CA-4 | `products.spec.ts`, `INT` | E2E-30 | POST `{}`: 400 |
| HU-02 CA-5 | `products.spec.ts`, `INT` | E2E-30 | POST repetido: 409; `exists` |
| HU-02 CA-6 / HU-E3 | `products.spec.ts`, `catalog.controller.spec.ts`, `INT` | E2E-30 | |
| HU-02 CA-7 | `products.spec.ts`, `INT` | E2E-30 | POST: auditoría en la respuesta |
| HU-02 CA-8 | (UI) | E2E-30 (modal; foco y Escape: `test.fail`) | DELETE: 204 |
| HU-02 CA-9 | `INT` (`token` en el body: 400) | E2E-30 | |
| HU-02 CA-10 | `all-exceptions.filter.spec.ts`, `INT` | E2E-20 (500 simulado) | |
| HU-03 CA-1 | `auth.service.spec.ts`, `auth.controller.spec.ts`, `INT` | E2E-10 | POST 200; GET 404 |
| HU-03 CA-2 | `auth.service.spec.ts`, `INT` | E2E-10 | |
| HU-03 CA-3 | `guards.spec.ts`, `INT` | E2E-50 | sin token: 401 |
| HU-03 CA-4 | `auth.controller.spec.ts`, `INT` | E2E-10, 50, 90 | |
| HU-03 CA-5 / HU-04 CA-4 | `guards.spec.ts`, `INT` | E2E-40 | manager POST/DELETE: 403 |
| HU-03 CA-6 | `auth.service.spec.ts`, `INT` | E2E-90 | |
| HU-04 CA-1/2 | matriz de roles en `INT` | E2E-40 | |
| HU-04 CA-3 | (UI) | E2E-40 | |
| HU-E1 | 15 suites, 227 pruebas | | `npm test`: verde |
| HU-E2 | `health.controller.spec.ts`, `INT` (200, 503; cuerpo del 503 con `it.failing`) | | `GET /health`: 200 |
| HU-E3 | `catalog.controller.spec.ts` | E2E-30 | |
| Seguridad observable (cabeceras, cookies, CSRF, XSS) | `INT` | E2E-50 | cabeceras de `/health` |
