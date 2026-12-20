# Uso de inteligencia artificial

## Herramientas
- **Claude Code** (modelos Claude Opus 5.5 y Sonnet 5.5): análisis de requerimientos, plan, implementación y revisión.

## Cómo se usó
1. **Análisis y plan** (modo plan, sin tocar código). La IA leyó el PDF, el CSV y el `docker-compose.yml`, y analizó el CSV con un script. Detectó dos cosas que cambiaron el diseño:
   - El PDF pide varias prácticas técnicas inseguras (contraseñas legibles, JWT eterno, secreto en el Front, credenciales en la URL, borrado con GET, CORS abierto, errores con stack, UPC numérico).
   - El CSV trae unas 20 filas problemáticas (UPC mal formados, duplicados, subcategorías que no corresponden, fechas inválidas).
   Producto es quien define el qué; el equipo técnico decidió el cómo. Planes en [`planes/`](planes/).
2. **Prompt de implementación**: [`prompts/01-prompt-implementacion.md`](prompts/01-prompt-implementacion.md). Con ese prompt se implementó el sistema por fases, con commits pequeños.
3. **Implementación**: la IA escribió el código; las decisiones se revisaron antes de cada fase.

## Qué se aceptó, qué se modificó y qué se descartó

| Tema | Decisión | Motivo |
|---|---|---|
| Contrato literal de endpoints del PDF | **Modificado**: login por POST, borrado con DELETE, token en cookie, auditoría fijada por la API | Decisión del equipo: máxima seguridad. Cada cambio está en README › Supuestos y decisiones |
| Filas inválidas del CSV | **Aceptado con ajuste**: se rechazan con motivo en vez de cargarlas o corregirlas a ciegas | Corregir un UPC en silencio puede asociar un producto al código de otro. Queda como supuesto a validar con producto |
| `csv-parse` como dependencia (propuesto en el prompt) | **Descartado**: se escribió un parser RFC 4180 propio de ~50 líneas con pruebas | Una dependencia menos y la lógica se puede probar sin instalar nada |
| `@nestjs/terminus` para `/health` (propuesto en el prompt) | **Descartado**: controlador simple con `SELECT 1` | Misma función con menos código y sin acoplarse a la API de una librería |
| Upsert de productos al recargar el CSV | **Modificado**: un UPC existente no se sobrescribe | Evita pisar ediciones hechas desde el sistema |
| Contenedores de API y Front en docker-compose | **Pospuesto**: solo PostgreSQL en Docker | No se pudo probar un build de contenedores; se prefirió no entregar algo sin verificar |
| `.env` en el repositorio | **Modificado**: `npm run setup` lo genera | Un secreto en Git queda para siempre en el historial |

## Qué se verificó y qué no
Primero se escribió todo el código sin poder instalar dependencias; después de instalarlas se verificó de punta a punta:
- **Compilación y pruebas**: `tsc` sin errores en API y Front, 52 pruebas Jest en verde y `next build` correcto.
- **Base de datos**: migraciones aplicadas con `prisma migrate deploy` y CHECK del UPC activo. `npm run load` carga 109 productos, rechaza 10 filas con su motivo y cuenta 1 duplicado exacto (120 en total). Una segunda ejecución no inserta nada.
- **API en ejecución** (recorrido con curl): 401 sin token, con token basura y con `alg:none`; 403 para manager en crear, editar y eliminar; 404, 409 y 400 con mensajes por campo; sesión por cookie con CSRF (403 sin `X-Requested-With`); refresh rotativo, revocado tras el logout; límite de intentos de login (429 desde el intento 11); `/health` con la base de datos.
- **Front en ejecución**: redirección a `/login` sin sesión, login y listado a través del proxy `/api`, y cabeceras de seguridad. No se recorrió la interfaz en un navegador.

**Revisión de código (`/code-review`)**: entregó 10 hallazgos. De ellos, 9 eran reales y se corrigieron (los de la API se comprobaron en ejecución; los del Front solo compilan y pasan el typecheck, sin probarse en un navegador): la sesión se perdía al recargar con el access token vencido, la renovación del refresh token no era atómica y podía cerrar todas las sesiones, el límite de intentos compartía la IP del proxy, el login no tenía tope por IP, las cuentas semilla podían quedar con contraseña por defecto, las cookies no eran `Secure` por defecto en producción, la carga del CSV no validaba el formato de los códigos, la paginación no tenía límites y `?saved=__proto__` rompía el listado. El décimo (un JSON malformado devolvería 500) no se reproduce: se probó y devuelve 400; se añadió igual el manejo del 413, que sí se comprobó. Aparte, el revisor excluyó por su alcance un comentario sobre `docker-compose.yml`, que es el archivo original de la prueba y no se modificó.

**Revisión de seguridad independiente** (un agente distinto, sin conocer mis conclusiones): sin hallazgos críticos ni altos. De sus 2 medios y 8 bajos se aplicaron los que arreglan un riesgo real sin romper el enunciado: Postgres y Adminer enlazados a `127.0.0.1`, `/auth/refresh` ya no devuelve el token en el body, HSTS en producción, limpieza de refresh tokens vencidos, rango válido de ids (antes un id enorme llegaba a la BD) y tope de longitud en la clave del limitador. Se descartaron, con el motivo en el README: las contraseñas de prueba fijas (las exige el PDF), el bloqueo por cuenta (permitiría dejar fuera al usuario real) y el access token no revocable (aceptable con 15 min).

Errores que aparecieron al compilar y ejecutar, ya corregidos: un tipo incorrecto en la paginación, mensajes de validación duplicados y un `tsconfig` que generaba `dist/src/main.js` en vez de `dist/main.js`.
