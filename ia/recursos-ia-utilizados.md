# Recursos de IA utilizados

Documento para el evaluador: resume qué herramientas de IA se usaron para implementar esta prueba, cuántos tokens consumieron, cuánto costarían a precios de lista y cuánto tiempo tomó. Todas las cifras salen de metadatos reales (transcripciones de Claude Code y `git`). Donde un dato no existe se indica "no disponible". No se incluye contenido de conversaciones.

Fecha de generación: 2026-12-20 (UTC; comando `date`: 03:57 UTC).

## 1. Resumen ejecutivo

| Concepto | Valor |
|---|---|
| Herramienta | Claude Code (CLI) |
| Modelos | Claude Sonnet 5.5 (`claude-sonnet-5-5`) y Claude Opus 5.5 (`claude-opus-5-5`) |
| Solicitudes al modelo (deduplicadas) | 273 |
| Tokens totales (entrada + salida + cache) | 30 919 621 |
| Tokens de salida (generados) | 441 657 |
| Costo estimado a precios de lista de API | **aprox. USD 11,02** |
| Inicio / fin (UTC) | 2026-12-20 02:39:29 / 03:57:33 |
| Duración transcurrida | 1 h 18 min (1,30 h) |
| Tiempo activo (intervalos < 10 min) | 1,30 h (no hubo pausas de 10 min o más) |
| Agentes | 2 sesiones principales, 2 subagentes, 11 agentes de workflow (el 11.º es el que redacta este documento) |
| Commits en Git | 12 (hasta el momento de generar el documento) |

El 94 % de los tokens son lecturas de cache (barata); la parte "nueva" que paga tarifa completa es mucho menor, por eso el costo es bajo respecto al volumen.

## 2. Herramientas y modelos

- **Claude Code**: agente de programación en terminal. Fue la única herramienta de IA usada.
- **Sesión principal** (Sonnet 5.5 en la mayor parte; Opus 5.5 en 10 solicitudes; no se verificó para qué fase): análisis del PDF y del CSV, plan, implementación del API NestJS y del Front Next.js, commits y coordinación.
- **Subagentes** (2, Sonnet 5.5): revisiones independientes (revisión de código y de seguridad) lanzadas durante la sesión principal.
- **Agentes del workflow** (Sonnet 5.5, 11 agentes en el workflow `wf_fb231bdb-504`): pirámide de pruebas unitarias e integración, contenedores en `docker-compose`, pruebas E2E/UAT con Playwright, análisis de criterios de aceptación y DoD, cinco agentes de análisis de seguridad (autenticación y secretos; autorización y entrada de la API; Front, infraestructura y cadena de suministro; pruebas dinámicas; verificación y documentación) y este documento.
- El modelo exacto por solicitud se leyó del campo `message.model` de las transcripciones; no se detectó ningún otro modelo.

## 3. Tokens por modelo y categoría

Fuente: campo `message.usage` de cada respuesta del asistente, deduplicado por `message.id` + `requestId`.

| Origen | Modelo | Solicitudes | Entrada | Salida | Cache escritura | Cache lectura | Total |
|---|---|---:|---:|---:|---:|---:|---:|
| Sesión principal | Sonnet 5.5 | 115 | 268 | 208 486 | 372 985 | 19 749 218 | 20 330 957 |
| Sesión principal | Opus 5.5 | 10 | 24 | 15 556 | 59 224 | 577 612 | 652 416 |
| Subagentes | Sonnet 5.5 | 15 | 30 | 15 414 | 156 494 | 603 769 | 775 707 |
| Workflow | Sonnet 5.5 | 133 | 266 | 202 201 | 740 068 | 8 218 006 | 9 160 541 |
| **Total** | | **273** | **588** | **441 657** | **1 328 771** | **29 148 605** | **30 919 621** |

Suma de control: 588 + 441 657 + 1 328 771 + 29 148 605 = 30 919 621.

Totales solo de Sonnet 5.5: 263 solicitudes, entrada 564, salida 426 101, cache escritura 1 269 547, cache lectura 28 570 993.

## 4. Costo estimado

Es un costo **estimado a precios de lista de la API**, no lo facturado. El costo real depende del plan del usuario (suscripción o API).

Fórmula: `costo = (entrada x tarifa_entrada + salida x tarifa_salida + cache_escritura x tarifa_escritura + cache_lectura x tarifa_lectura) / 1 000 000`.

| Modelo | Entrada USD/MTok | Salida USD/MTok | Cache escritura USD/MTok | Cache lectura USD/MTok |
|---|---:|---:|---:|---:|
| Sonnet 5.5 | 2,00 | 10,00 | 2,50 (1,25 x entrada) | 0,10 |
| Opus 5.5 | 4,00 | 20,00 | 5,00 (1,25 x entrada) | 0,20 |

Fuente: skill `claude-api` de Claude Code (tabla de modelos en caché del 2026-11-03 y notas de cada modelo para el precio de lectura de cache). La tarifa de escritura de cache (1,25 x, TTL de 5 min) viene de la guía de caché de ese mismo skill; la transcripción no indica si se usó TTL de 5 min o 1 h, por lo que asumo 5 min (con 1 h la escritura costaría más).

| Origen | Solicitudes | Costo estimado (USD) |
|---|---:|---:|
| Sesión principal, Sonnet 5.5 | 115 | 4,99 |
| Sesión principal, Opus 5.5 | 10 | 0,72 |
| Subagentes, Sonnet 5.5 | 15 | 0,61 |
| Workflow, Sonnet 5.5 | 133 | 4,69 |
| **Total** | 273 | **11,02** |

## 5. Duración

- Inicio: 2026-12-20 02:39:29 UTC. Fin (última marca de tiempo antes de generar este documento): 2026-12-20 03:57:33 UTC.
- Duración transcurrida: 1,30 h. Tiempo activo (suma de intervalos entre mensajes menores a 10 min): 1,30 h, es decir, sin pausas largas.
- Sesión principal 1: 74,9 min; sesión principal 2: 15,8 min (comenzó 03:07 UTC).
- Workflow lanzado a las 03:17 UTC. Duración de cada agente (de su primera a su última marca de tiempo): pirámide unitaria/integración 24,5 min; docker-compose 22,2 min; Playwright E2E/UAT 33,6 min; criterios de aceptación y DoD 36,5 min; seguridad: autenticación 35,1 min, autorización y entrada 35,8 min, front e infraestructura 35,9 min, pruebas dinámicas 37,9 min, verificación y documentación 40,2 min; este documento 40,4 min (parcial al momento de medir). El journal del workflow solo registra fase y orden de inicio/fin, sin marcas de tiempo, por lo que no hay duración por fase, solo por agente.
- Las fases del journal: "Pruebas y contenedores" (2 agentes en paralelo), "E2E y UAT" (1), "Seguridad y criterios" (5 en paralelo y luego 1 de verificación), "Recursos de IA" (1).
- Los commits del código base van de 21:00 a 21:27 (hora local UTC-6), es decir, 03:00 a 03:27 UTC.

## 6. Agentes, paralelismo y herramientas

- Agentes: 2 transcripciones de sesión principal, 2 subagentes y 11 agentes de workflow. Paralelismo máximo observado: 5 agentes de workflow simultáneos (fase de seguridad y criterios).
- Invocaciones de herramientas (conteo en las transcripciones): Bash 228, Write 78, Edit 53, StructuredOutput 11, Read 10, TaskStop 5, SendMessage 4, ToolSearch 4, ExitPlanMode 2, Agent 1, AskUserQuestion 1, ListAgents 1, SubagentHandback 1, Workflow 1.
- Skills usados: `claude-api` (tarifas de este documento), `code-review`, `security-review`, `workflow-authoring`.
- La lectura de transcripciones y del código de los agentes del workflow incluye las llamadas de cada agente; el total de la sesión principal es menor porque el trabajo de pruebas y análisis se delegó.

## 7. Resultados producidos

- Commits: 12 en el momento de medir. En conjunto, 13 205 líneas añadidas y 45 eliminadas (`git log --shortstat`). Por área: API 10 786 añadidas / 34 eliminadas; Front (`web/`) 1 803 / 2; carpeta `ia/` 209 / 3. Hay además cambios sin commit (pruebas, Playwright, docker-compose, documentos) que no están en esas cifras.
- Pruebas automatizadas (según `docs/piramide-de-pruebas.md`): 227 en Jest, 15 suites (142 unitarias y 85 de integración; 54 preexistentes y 173 nuevas), cobertura 97,66 % de líneas; 55 pruebas E2E/UAT con Playwright (Chrome real) en `e2e/`, con 8 capturas de evidencia en `docs/evidencia-uat/`.
- Documentos generados: pirámide de pruebas, análisis de seguridad, criterios de aceptación y DoD, contenedores y este documento (índice en la sección 10).

## 8. Uso de la IA con criterio humano

- El equipo decidió que la seguridad y la escalabilidad prevalecen sobre el texto literal del PDF (login por POST, DELETE, cookies httpOnly, auditoría fijada por el servidor, UPC como CHAR(12), entre otras desviaciones), todas documentadas en el README.
- Producto define el qué; ingeniería decide el cómo. Las decisiones se revisaron antes de cada fase.
- Hubo revisiones independientes (revisión de código y de seguridad por subagentes y por el workflow), y se corrigieron errores introducidos por la IA, registrados en `ia/README.md` (por ejemplo, los commits `fix: hallazgos de la revisión de código...` y `fix(security): ...`).
- Se rechazaron propuestas de la IA o del prompt cuando no convenían (por ejemplo, dependencias innecesarias) y se exigió verificar contra ejecución antes de declarar éxito.

## 9. Limitaciones y trazabilidad

- Fuentes: transcripciones JSONL de Claude Code de este proyecto (sesiones, subagentes y agentes del workflow), `journal.jsonl` del workflow, y `git log`/`git diff`. Script de extracción de metadatos hecho con Node, fuera del repositorio.
- Los totales son hasta el momento de generar el documento y **no incluyen los tokens de este mismo agente** (su transcripción estaba en curso; las cifras pueden incluir un tramo parcial suyo).
- No se pudo medir: otra sesión de Claude que haya gestionado el repositorio remoto (no hay su transcripción en el directorio revisado); trabajo previo a las 02:39 UTC si lo hubo en otras ubicaciones; la facturación real; el TTL de cache usado; tokens de razonamiento (no se separan en `usage`, están incluidos en la salida cuando aplica).
- El tiempo "activo" no distingue entre trabajo del modelo y espera humana; la duración se obtiene de marcas de tiempo.
- Las tarifas pueden cambiar; el costo no es una factura.
- La suma de solicitudes puede variar levemente si una respuesta se repite con id distinto; se deduplicó por `message.id` + `requestId`.

## 10. Índice cruzado

- [`ia/README.md`](README.md): uso de IA y decisiones aceptadas, modificadas o descartadas.
- [`docs/piramide-de-pruebas.md`](../docs/piramide-de-pruebas.md): pruebas por capa.
- [`docs/analisis-de-seguridad.md`](../docs/analisis-de-seguridad.md): análisis de seguridad.
- [`docs/acceptance-criteria-y-dod.md`](../docs/acceptance-criteria-y-dod.md): criterios de aceptación y DoD.
- [`docs/contenedores.md`](../docs/contenedores.md): contenedores y `docker-compose`.
