# Catálogo de Productos UPC

Aplicación full-stack para administrar un catálogo de productos identificados por código UPC.
**NestJS** (API) · **Next.js** (Front) · **PostgreSQL** · Prisma · JWT con roles (`admin` y `manager`).

Las instrucciones originales de la prueba están en `PruebaTecnica_Productos_UPC.pdf`.

## Requisitos
- Node.js 20 LTS o 22 LTS (se usa `node --env-file`, disponible desde 20.6)
- Docker Desktop (o Docker Engine + Compose v2)
- Puertos libres: 5432 (PostgreSQL), 3000 (API) y 3001 (Front)

## Levantar el proyecto (desde cero)

```bash
npm run setup        # crea .env con un JWT_SECRET aleatorio (no se versiona)
npm run db:up        # PostgreSQL 16 en Docker (espera a que esté healthy)
npm run install:all  # instala dependencias de api/ y web/
npm run migrate      # crea las tablas (migraciones de Prisma)
npm run load         # carga inicial del CSV + usuarios admin y manager
```

Luego, en dos terminales:

```bash
npm run dev:api      # API en http://localhost:3000
npm run dev:web      # Front en http://localhost:3001
```

Abre http://localhost:3001 e inicia sesión.

> Si el puerto 5432 está ocupado, usa otro: `POSTGRES_PORT=5433 npm run setup` y `POSTGRES_PORT=5433 npm run db:up`.

### Carga inicial
`npm run load` es **idempotente**: se puede ejecutar varias veces sin duplicar nada. Un producto cuyo UPC ya existe no se sobrescribe (se respetan las ediciones hechas desde el sistema). Imprime un resumen con la cantidad de categorías, subcategorías y productos cargados, los duplicados, las filas rechazadas (con su motivo) y las advertencias. El mismo detalle de rechazos queda guardado en las tablas `import_runs` e `import_rejects`.

Resultado con el `data/productos.csv` entregado:

| Concepto | Cantidad |
|---|---|
| Filas leídas | 120 |
| Categorías / subcategorías | 5 / 17 |
| Productos cargados | 109 |
| Duplicados exactos (misma fila repetida; se cargan una sola vez) | 1 |
| Filas rechazadas (con motivo registrado) | 10 |
| Advertencias (la fila sí se carga) | 2 |

Cada fila del CSV termina en una de esas categorías; ninguna se pierde en silencio.

### Credenciales de prueba (solo desarrollo)

| Usuario | Contraseña | Rol | Permisos |
|---|---|---|---|
| `admin@prueba.local` | `Admin123!` | admin | Consultar, crear, editar y eliminar |
| `manager@prueba.local` | `Manager123!` | manager | Solo consultar |

Ejemplo de login con curl (las credenciales van en el body, nunca en la URL):

```bash
curl -s -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@prueba.local","password":"Admin123!"}'
# { "accessToken": "eyJ...", "user": { "email": "admin@prueba.local", "role": "admin" } }

curl -s http://localhost:3000/products -H "Authorization: Bearer <accessToken>"
```

`api/requests.http` contiene el flujo completo de pruebas manuales (incluye los casos 401, 403, 404, 409 y 400).

Si alguien olvida su contraseña, soporte la restablece (las contraseñas no son recuperables):

```bash
npm --prefix api run user:reset-password -- usuario@dominio.com
```

## Variables de entorno
`npm run setup` genera el archivo `.env` en la raíz. Las variables principales:

| Variable | Uso |
|---|---|
| `DATABASE_URL` | Conexión de la API a PostgreSQL |
| `JWT_SECRET` | Secreto de firma (HS256). **Solo lo conoce la API**; la API no arranca si falta o tiene menos de 32 caracteres |
| `CORS_ORIGINS` | Orígenes permitidos (lista separada por comas) |
| `COOKIE_SECURE` | Cookies `Secure`. Por defecto es `true` si `NODE_ENV=production` y `false` en desarrollo |
| `TRUST_PROXY` | Proxy en el que confía la API para obtener la IP real del cliente (por defecto `loopback`, el proxy `/api` de Next en la misma máquina). Ajústalo según tu despliegue |
| `SEED_ADMIN_PASSWORD`, `SEED_MANAGER_PASSWORD` | Contraseñas de los usuarios iniciales. **Obligatorias**: `npm run load` falla si faltan (nunca se crea una cuenta con una contraseña por defecto). `npm run setup` las genera para desarrollo; cámbialas fuera de un entorno local |
| `CSV_PATH` | Ruta del CSV (por defecto `../data/productos.csv`) |
| `API_URL` | Dónde está la API, para el proxy `/api/*` del Front |

## Pruebas automatizadas
```bash
npm test             # Jest: carga del CSV, validaciones, login/token, roles y CSRF
```

## Endpoints

| Método | Ruta | Rol |
|---|---|---|
| POST | `/auth/login` · `/auth/refresh` · `/auth/logout` | público |
| GET | `/auth/me` | autenticado |
| GET | `/products` (opcional `?search=&page=&pageSize=`) · `/products/:id` | admin, manager |
| GET | `/products/exists?upcCode=` | admin |
| POST | `/products` | admin |
| PATCH | `/products/:id` | admin |
| DELETE | `/products/:id` | admin |
| GET | `/categories` · `/categories/:categoryCode/subcategories` | admin, manager |
| GET | `/health` | público |

Errores: `{ statusCode, error, message, correlationId }`. El `correlationId` también viaja en el header `X-Correlation-Id`; con él soporte encuentra el detalle técnico completo en los logs del servidor.

## Arquitectura
- `api/` NestJS: módulos `auth`, `users`, `products`, `catalog`, `import`, `health`, `common`. Controladores delgados; reglas de negocio en servicios.
- `web/` Next.js (App Router). El navegador habla solo con su propio origen (`/api/*`); Next reenvía a la API, así la sesión viaja en cookies del mismo origen.
- Base de datos: `categories 1—N sub_categories 1—N products`, más `users`, `refresh_tokens`, `import_runs`, `import_rejects`.

## Supuestos y decisiones

Producto define **qué** necesita el sistema; estas son las decisiones técnicas de **cómo** construirlo, tomadas por el equipo de ingeniería con criterios de seguridad, escalabilidad y buenas prácticas. En cada caso se conserva la necesidad de negocio original.

| Necesidad de negocio | Indicación del PDF | Decisión técnica | Por qué | Cómo probarlo |
|---|---|---|---|---|
| Soporte puede recuperar el acceso de un usuario | Contraseña legible en la base de datos | Contraseñas con hash **argon2id**; soporte restablece con `npm --prefix api run user:reset-password -- <email>` | Quien lea la BD (o un respaldo) no obtiene contraseñas reales (CWE-256) | Revisar la columna `password_hash` |
| Iniciar sesión | `GET /auth/login?username=&password=` | `POST /auth/login` con JSON `{ email, password }` | Una URL queda en logs, historial y proxies (CWE-598) | `api/requests.http` |
| Saber por qué falló el login | 401 que indica si el usuario no existe o la contraseña es incorrecta | Mensaje único `Credenciales inválidas`, tiempo de respuesta constante, límite de 10 intentos/min por IP+correo y de 30/min por IP (frena probar una contraseña común contra muchos correos) | Evita enumerar usuarios y la fuerza bruta (CWE-204, CWE-307) | 11 logins fallidos seguidos → 429 |
| Que el usuario no tenga que volver a iniciar sesión a cada rato | JWT que no expira; el Front envía el `JWT_SECRET` en cada petición | Access token de 15 min + **refresh token** de 7 días, rotativo y revocable; el secreto vive **solo en la API** y el header `X-Jwt-Secret` se ignora | Un secreto en el Front lo expone a cualquiera y permite falsificar tokens; un token eterno no se puede revocar (CWE-798, CWE-613) | Tests de guards; el Front renueva la sesión sin pedir login |
| Mantener la sesión al recargar | Token en `localStorage` y en el body de crear/editar/eliminar | Cookies `httpOnly` + `SameSite=Strict`, y header `X-Requested-With` obligatorio en métodos que modifican datos. Para clientes de API se acepta `Authorization: Bearer`. Un campo `token` en el body se rechaza (400) | `localStorage` lo puede leer cualquier script inyectado (XSS) (CWE-922, CWE-352) | Test de CSRF; manager sin header → 403 |
| Que Front y API se conecten | La API acepta cualquier origen (CORS abierto) | Lista blanca de orígenes (`CORS_ORIGINS`) y proxy `/api` en el Front | Un sitio ajeno no debe poder consultar la API con la sesión del usuario (CWE-942) | Petición con otro `Origin` |
| Eliminar un producto desde la tabla | `GET /products/:id/delete` | `DELETE /products/:id` con confirmación en el Front | GET debe ser seguro: un enlace, una imagen o un prefetch no deben borrar datos (CWE-352) | `api/requests.http` |
| Que soporte identifique un error rápido | La respuesta incluye el mensaje técnico completo | La respuesta lleva `correlationId`; el detalle completo (stack) queda en los logs del servidor con ese mismo identificador | Los stack traces ayudan a un atacante (CWE-209) | Provocar un error y buscar el `correlationId` en el log |
| El UPC siempre tiene 12 dígitos | Guardarlo como campo numérico | `CHAR(12)` con `CHECK (~ '^[0-9]{12}$')` e índice único | Un UPC es un identificador, no una cantidad: como número pierde los ceros iniciales (el CSV trae `010433218194`) | Intentar insertar `12345` en la BD |
| Auditoría confiable | El Front envía DateAdded, AddedBy, UpdatedDate y ModifiedBy | La API los fija con su reloj UTC y el usuario del token; si el cliente los envía → 400. El Front los muestra al recibir la respuesta | Un cliente no debe poder falsear quién y cuándo (CWE-807) | `api/requests.http` |
| Avisar rápido de un UPC repetido | Descargar todo el catálogo para revisarlo en el Front | `GET /products/exists?upcCode=` con aviso mientras se escribe; la garantía real es la restricción única de la BD (409) | No escala y es una carrera: dos admins pueden crear el mismo UPC a la vez | Formulario de producto |
| Instalar fácilmente | Carga inicial sin token | Comando de consola `npm run load` (no hay endpoint público de carga) | Un endpoint abierto permitiría a cualquiera disparar escrituras en la BD | `npm run load` |
| Que el evaluador levante todo sin configurar | `.env` dentro del repositorio | `npm run setup` genera el `.env` con un `JWT_SECRET` aleatorio; el `.env` no se versiona | Un secreto en Git queda para siempre en el historial (CWE-798) | `npm run setup` |

### Cómo se trata cada fila problemática del CSV
La regla es: **ninguna fila se pierde, pero ninguna fila inválida contamina el catálogo**. Nunca se "adivina" un UPC (no se rellenan ceros ni se reinterpretan letras), porque corregir en silencio podría asociar un producto al código de otro.

| Fila (Id) | Situación | Resultado |
|---|---|---|
| 2 (repetida) | Fila idéntica a otra | Se carga una sola vez y se cuenta como duplicado exacto |
| 50 (repetido) | Mismo Id, productos distintos con UPC distinto | Se cargan ambos (el Id del CSV es solo informativo: `source_id`) |
| 101 | Mismo UPC que el Id 9, con otros datos | Rechazada; se conserva la primera aparición |
| 102 | UPC con cero inicial `010433218194` | Se carga (el cero se conserva) |
| 103, 104, 105 | UPC de 11 dígitos, en notación científica (`4.24E+11`) y con la letra O | Rechazadas: no se pueden corregir con certeza |
| 107 | UPC con espacios | Se carga tras quitar espacios |
| 108 | Códigos en minúscula (`lac`, `lac-yog`) | Se carga normalizado a mayúsculas |
| 109, 110 | Descripción con comas y comillas dobles | Se cargan con el texto intacto |
| 111 | Descripción vacía | Se carga con advertencia |
| 112 | Subcategoría `LAC-LEC` bajo la categoría `BEB` | Rechazada: viola la regla de pertenencia |
| 113, 114 | Categoría vacía / subcategoría vacía | Rechazadas: son obligatorias |
| 115 | Fecha inexistente (30 de febrero) | Rechazada |
| 116 | Fecha en formato no ISO (`15/03/2026 10:00`) | Rechazada |
| 117 | `UpdatedDate` anterior a `DateAdded` | Se carga con advertencia |
| 118 | Coma sin comillas que desplaza las columnas | Rechazada (10 columnas en lugar de 9) |

**Supuesto a validar con producto:** el PDF dice que se carguen "todas las filas tal como vienen". Se interpreta como "ninguna fila se pierde sin dejar rastro"; las filas que violan las reglas de negocio (UPC de 12 dígitos, jerarquía, obligatorios) quedan en `import_rejects` con su motivo para que alguien las corrija en origen. Si producto prefiere cargarlas igualmente, la alternativa es corregirlas en el CSV y volver a ejecutar `npm run load`.

### Otros supuestos
- La descripción (`upcDescription`) no es obligatoria: el PDF solo exige UPC, categoría y subcategoría.
- Las categorías del CSV no traen nombre; se muestra su código.
- Un producto cuyo UPC ya existe no se sobrescribe al volver a cargar el CSV.
- El listado devuelve todo el catálogo por defecto (120 filas); `page` y `pageSize` están disponibles si crece.
- Los contenedores de la API y el Front no están en `docker-compose.yml`: el compose entregado solo levanta PostgreSQL y la API/Front se ejecutan con `npm`.
- El límite de intentos de login es en memoria (una sola instancia de la API); con varias instancias habría que moverlo a un almacén compartido, como Redis.
- `docker-compose.yml`: PostgreSQL y Adminer solo escuchan en `127.0.0.1` (no en toda la red). La contraseña de la base (`prueba123`) y las de los usuarios de prueba son las que define el enunciado y son **solo para desarrollo**; en cualquier otro entorno hay que cambiarlas.
- Un access token ya emitido sigue siendo válido hasta 15 minutos tras un logout o un restablecimiento de contraseña (los refresh tokens sí se revocan al instante). Es el compromiso habitual de un JWT de vida corta.
- El login se limita por IP y por IP + correo, pero no se bloquea la cuenta tras N fallos: así un atacante no puede dejar fuera al usuario real. Para ataques distribuidos conviene añadir un WAF o un contador compartido.
- Dependencias: `npm audit` reporta vulnerabilidades altas solo en herramientas de compilación (`prisma` CLI en la API y `postcss` dentro de `next` en el Front), no en el código que atiende peticiones. Corregir la del Front exige saltar a una versión mayor de Next, por lo que queda como riesgo aceptado y documentado.
- Detrás de un proxy inverso propio hay que ajustar `TRUST_PROXY`, para que los límites de intentos usen la IP real del cliente.

## Uso de IA
Ver la carpeta [`ia/`](ia/README.md).
