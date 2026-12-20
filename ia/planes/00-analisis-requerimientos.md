# Análisis de requerimientos — Catálogo de Productos UPC

Herramienta: Claude Code (modo plan). Entrada: `PruebaTecnica_Productos_UPC.pdf`, `data/productos.csv`, `docker-compose.yml`, `README.md`.

## Contexto
Aplicación full-stack (NestJS, Next.js, PostgreSQL) que carga `data/productos.csv`, expone una API de gestión de productos y ofrece un Front con login JWT y roles (admin y manager). Obligatorio: HU-01 a HU-04. Extras: HU-E1 (Jest), HU-E2 (/health), HU-E3 (selects dependientes).

## Quién decide qué
El PDF lo escribió una persona de producto no técnica. Producto define el **qué**: necesidades, historias y reglas de negocio. Ingeniería decide el **cómo**: seguridad, escalabilidad y buenas prácticas. Cuando una indicación técnica del PDF es insegura o mala práctica, se implementa una alternativa segura que conserve la necesidad de negocio, y se documenta la decisión en un lenguaje que producto entienda.

Decisión del equipo: priorizar la máxima seguridad, aunque cambie el contrato literal de endpoints del PDF.

Riesgo: el evaluador podría probar las rutas literales del PDF (30 % de "Funcionalidad obligatoria"). Se mitiga con la tabla de decisiones en el README y con `api/requests.http`, que muestra el flujo equivalente.

## Indicaciones técnicas del PDF y decisión tomada
| Necesidad de negocio | Indicación del PDF | Decisión técnica |
|---|---|---|
| Soporte puede recuperar el acceso de un usuario | Contraseñas legibles en la BD | Hash argon2id y comando de reset de contraseña |
| Iniciar sesión | `GET /auth/login` con la contraseña en la URL | `POST /auth/login` con JSON |
| Saber por qué falló el login | 401 que revela si el usuario existe | Mensaje genérico, tiempo constante y rate limit |
| No re-loguearse a cada rato | JWT sin expiración y secreto enviado desde el Front | Access token corto, refresh token revocable, secreto solo en la API |
| Mantener la sesión tras recargar | Token en localStorage y en el body | Cookies httpOnly, SameSite=Strict y protección CSRF |
| Conectar Front y API | CORS abierto | Allowlist de orígenes |
| Eliminar un producto | `GET /products/:id/delete` | `DELETE /products/:id` |
| Que soporte identifique un error | Mensaje técnico completo en la respuesta | `correlationId` en la respuesta, detalle solo en logs |
| UPC de 12 dígitos | Guardarlo como número | `CHAR(12)` con CHECK; un número pierde los ceros iniciales |
| Auditoría confiable | El Front envía fechas y usuarios | La API los fija desde el reloj y el token |
| Avisar rápido de un UPC repetido | Descargar todo el catálogo en el Front | Endpoint `exists` y restricción única en la BD |
| Instalar fácil | Carga sin token y `.env` en el repo | Carga por CLI (o endpoint solo admin) y `.env.example` con `setup` |

## Hallazgos del CSV
Tiene 120 filas, de las cuales unas 20 son problemáticas. La regla de cada una está en el prompt (sección "Carga inicial"). Ninguna fila se pierde: cada una termina en `products` o en `import_rejects` con su motivo.
- Duplicados: fila idéntica (Id 2), Id repetido con productos distintos (Id 50) y UPC repetido con datos distintos (731135748917, Id 9 y 101).
- UPC inválidos: cero inicial (102), 11 dígitos (103), notación científica (104), letra O (105) y espacios (107).
- Códigos: minúsculas (108), descripción vacía (111), subcategoría que no pertenece a la categoría (112), categoría vacía (113) y subcategoría vacía (114).
- Fechas: inexistente, 30 de febrero (115), formato no ISO (116) y `UpdatedDate` anterior a `DateAdded` (117).
- Formato: campos entrecomillados con coma y comillas (109, 110) y una coma sin comillas que desplaza las columnas (118).

## Verificación del plan
- Cada criterio de aceptación de HU-01 a HU-04 y de los extras E1 a E3 queda cubierto por el prompt.
- Cada fila problemática del CSV tiene una regla explícita.
- El prompt se ejecuta en una sesión nueva de Claude Code. La primera respuesta debe ser un plan por fases, no código.
