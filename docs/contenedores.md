# Contenedores: API en docker-compose

## Decision y evidencia del enunciado

El PDF **no exige** contenedores de la API ni del Front como requisito obligatorio. Solo el extra HU-E2 menciona docker-compose:

- Seccion 2 (Antes de empezar): "Levantar la base de datos: `docker compose up -d` ... el servicio db debe estar (healthy)". Solo la base de datos se levanta con compose; la API usa el puerto 3000 y el Front el 3001 en la maquina del candidato.
- Seccion 3: "Base de datos: PostgreSQL (usando el docker-compose.yml entregado)". Compose se exige unicamente para la BD.
- Seccion 10 (README): "Pasos para levantar la base de datos, la API y el Front" (pasos documentados, no contenedores).
- HU-E2 (extra), criterios: "Endpoint /health que reporta el estado de la API y de la conexion a la base de datos" y "Usado como healthcheck en docker-compose".

Conclusion: la unica referencia a un servicio de aplicacion en compose es el criterio de HU-E2, que es un extra. Siguiendo la regla "solo si el PDF lo requiere", se agrego **unicamente el servicio `api`** con healthcheck contra `/health`. **No se agrego contenedor del Front** (ningun texto del PDF lo pide). Los servicios `db` y `adminer` quedaron intactos.

## Como levantar

Requisitos: `.env` en la raiz (lo genera `npm run setup`) con `JWT_SECRET` (minimo 32 caracteres) y, para la carga, `SEED_ADMIN_PASSWORD` y `SEED_MANAGER_PASSWORD`. Compose falla con un mensaje claro si falta `JWT_SECRET`; ningun secreto esta en el archivo.

```
docker compose up -d --build --wait api   # levanta db (si no esta), aplica migraciones y arranca la API
docker compose run --rm api node dist/cli/load.js   # carga inicial (idempotente) dentro del contenedor
curl http://127.0.0.1:3000/health
```

- Las migraciones se aplican en el arranque del contenedor (`prisma migrate deploy`, idempotente) y luego inicia `node dist/main.js`.
- La carga inicial usa el CSV montado en solo lectura (`./data:/data:ro`, `CSV_PATH=/data/productos.csv`).
- El Front se sigue ejecutando fuera de contenedor (`npm run dev`/`npm start` en `web/`) y se conecta a la API publicada en `127.0.0.1:${API_PORT}`.

## Variables (todas por entorno)

| Variable | Uso | Por defecto |
|---|---|---|
| `JWT_SECRET` | Secreto HS256 (obligatorio, compose aborta si falta) | sin valor |
| `API_PORT` | Puerto publicado en el host (solo 127.0.0.1) | 3000 |
| `CORS_ORIGINS` | Origenes permitidos | `http://localhost:3001` |
| `COOKIE_SECURE` | Cookies `Secure` (poner `true` tras HTTPS) | `false` |
| `TRUST_PROXY` | Saltos de proxy confiables | `loopback` |
| `SEED_ADMIN_PASSWORD`, `SEED_MANAGER_PASSWORD` | Contrasenas iniciales (solo para la carga) | vacio (la carga falla) |
| `POSTGRES_*` | Igual que antes; `DATABASE_URL` se arma con host interno `db:5432` | ver compose |

## Imagen

`api/Dockerfile` multi-stage con `node:22-alpine`: etapa build (`npm ci` desde `package-lock.json`, `prisma generate`, `nest build`), luego `npm prune --omit=dev` y reinstalacion de la misma version de `prisma` del lockfile (el CLI es necesario para `migrate deploy`). La etapa final copia solo `dist`, `node_modules` y `prisma`, corre como usuario `node` (no root) y define `HEALTHCHECK`. `api/.dockerignore` excluye `node_modules`, `dist`, `.env*`, `coverage` y `test`. Tamano de la imagen: unos 526 MB (la mayor parte es el motor de Prisma y las dependencias nativas).

## Verificacion realizada (ejecucion real)

Con `POSTGRES_PORT=55432` y `API_PORT=3010` para no tocar el contenedor `db` ya en marcha ni la API local del 3000:

1. `docker compose config -q`: valido. `docker compose build api`: correcto (aprox. 1 min 50 s la primera vez).
2. `docker compose up -d --wait api`: `db` no se recreo; la API quedo `running (healthy)`. El log mostro "No pending migrations to apply".
3. `GET /health` -> 200 `{"status":"ok","api":"up","database":"up",...}`.
4. Login de admin (POST `/auth/login`) -> token; `GET /products` -> 200, cabecera `X-Total-Count: 109` y 109 elementos.
5. `docker exec ... id` -> `uid=1000(node)`: no corre como root.
6. Camino desde cero: proyecto temporal `verifica-upc` (BD y volumen nuevos, puertos 55433 y 3011, `JWT_SECRET` generado al vuelo, sin `container_name` fijo): el arranque aplico `20261201000000_init` y `20261201000100_upc_check`; la API quedo healthy; `node dist/cli/load.js` creo los usuarios y cargo el CSV (10 filas rechazadas y 2 advertencias, igual que la carga local); segunda ejecucion: 0 insertados, 109 ya existentes, ningun usuario nuevo; login de admin -> 200.
7. Limpieza: `docker compose -p verifica-upc down -v`; despues no quedan contenedores, volumenes ni redes `verifica-upc`. En `prueba-upc` se ejecuto `docker compose rm -sf api`; `prueba-upc-db` sigue "Up (healthy)".

## Limitaciones

- No se verifico el Front en contenedor porque no se implemento (decision documentada arriba).
- El `container_name` fijo de `db` (viene del compose entregado) impide levantar dos proyectos compose a la vez sin ajustarlo; el servicio `api` no fija nombre.
- La API en contenedor usa `COOKIE_SECURE=false` por defecto porque se sirve por HTTP en local; en un despliegue con HTTPS debe ponerse `true`.
- La imagen resultante no se escaneo en busca de vulnerabilidades.
- Las migraciones se aplican en cada arranque; con varias replicas simultaneas convendria separarlas en un job.
