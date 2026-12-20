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
- **Verificado**: las migraciones SQL se aplicaron contra PostgreSQL 16 y el CHECK del UPC rechaza valores inválidos. La lógica de carga del CSV se ejecutó contra el archivo real: 120 filas leídas, 109 productos, 10 rechazos y 1 duplicado exacto (suman 120).
- **Sin verificar al momento de este commit**: compilación TypeScript, pruebas Jest, build de Next.js y ejecución de la API y el Front. Las dependencias de `npm` no se instalaron en la sesión de la IA (restricción del entorno), así que ese código se escribió sin compilarlo. Antes de entregar hay que ejecutar `npm run install:all`, `npm test`, `npm run migrate`, `npm run load` y recorrer `api/requests.http`.
