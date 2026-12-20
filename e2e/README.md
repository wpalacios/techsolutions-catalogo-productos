# Pruebas E2E y de aceptación de usuario (Playwright)

Suite que maneja el navegador real contra los servicios **ya en marcha**: Front `http://localhost:3001` y API `http://localhost:3000`. No levanta servidores propios.

## Requisitos

- Google Chrome instalado (se usa `channel: 'chrome'`; no se descargan navegadores ni se ejecuta `playwright install`).
- Node.js 20+.
- Servicios en marcha y con los datos cargados (`npm run db:up`, `npm run load`, `npm run dev:api`, `npm run dev:web`). Si no responden, la suite falla de inmediato con un mensaje claro.
- Catálogo con los 109 productos del CSV (la última prueba lo verifica).

## Cómo ejecutar

```bash
npm run install:e2e   # una vez, instala solo @playwright/test, typescript y tipos de Node
npm run test:e2e      # suite completa (55 pruebas, ~30 s)
```

Desde `e2e/`: `npx playwright test tests/40-manager.spec.ts` (un archivo), `npm run report` (informe HTML de la última corrida).

## Variables opcionales

| Variable | Por defecto |
|---|---|
| `E2E_BASE_URL` | `http://localhost:3001` |
| `E2E_API_URL` | `http://localhost:3000` |
| `E2E_ADMIN_PASSWORD` | contraseña de prueba del PDF |
| `E2E_MANAGER_PASSWORD` | contraseña de prueba del PDF |
| `E2E_EXPECTED_PRODUCTS` | `109` |

## Diseño

- **Un login por rol** en `support/global-setup.ts` (se guarda como `storageState` en `.auth/`, ignorado por git). Solo las pruebas de la pantalla de login inician sesión por la interfaz, y las que revocan o rotan sesiones (`90-sesion`) usan sesiones propias. Así no se agota el límite de intentos de login (10/min por IP y correo).
- **Orden determinista**: un worker y archivos numerados (`10-login`, `20-...`, `90-sesion`, `99-final`).
- **Datos**: las pruebas que escriben usan UPC con prefijo `99999` y los eliminan al terminar (`afterEach`/fixture `makeProduct`); `99-final` barre huérfanos y comprueba que quedan exactamente 109 productos. Los productos cargados son de solo lectura.
- **Atención**: el runner de Playwright aplica el `storageState` de la configuración también a `request.newContext()`. Los contextos "sin sesión" deben fijar un estado vacío (`EMPTY_STATE` en `support/api.ts`); de lo contrario heredan la sesión del admin.
- Evidencias en fallo (traza, captura, video) en `test-results/`; informe HTML en `playwright-report/` (ambos ignorados por git).
