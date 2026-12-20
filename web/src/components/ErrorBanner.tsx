import { ApiError } from '@/lib/api';

/** Muestra el mensaje de la API y el código de soporte (correlationId) para que soporte ubique el detalle técnico en los logs. */
export function ErrorBanner({ error }: { error: ApiError }) {
  return (
    <div className="error" role="alert">
      <p>{error.message}</p>
      {error.correlationId && <small>Código de soporte: {error.correlationId}</small>}
    </div>
  );
}
