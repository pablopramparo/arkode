import { useEffect, useState } from 'react';
import { Button } from '@heroui/react';
import { inputStyle } from './TaskCreateWizard';
import { primaryPillStyle } from '../lib/pillStyles';
import {
  clearDriveOAuthClient,
  fetchDriveOAuthClientStatus,
  saveDriveOAuthClient,
  type DriveOAuthClientStatus,
} from '../lib/driveOAuthClient';

export function DriveOAuthClientSection() {
  const [status, setStatus] = useState<DriveOAuthClientStatus | null>(null);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<DriveOAuthClientStatus>) {
    setBusy(true);
    setError(null);
    try {
      const next = await action();
      setStatus(next);
      setClientId(next.clientId ?? '');
      setClientSecret('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void run(fetchDriveOAuthClientStatus);
  }, []);

  const pending = status?.connections.filter((c) => c.connected && !c.usesOwnClient) ?? [];

  return (
    <div>
      <h2 className="mb-1 text-base font-semibold">Credenciales de Google Drive</h2>
      <p className="mb-3 text-sm" style={{ color: 'var(--muted)' }}>
        Client ID propio para Copia externa, Recuperación de Arkode y Pocket. Sin uno, se usa el compartido de rclone,
        que Google limita y que rclone anunció que va a dejar de funcionar durante 2026.
      </p>
      <ol className="mb-3 list-decimal pl-5 text-sm" style={{ color: 'var(--muted)' }}>
        <li>En console.cloud.google.com, creá (o elegí) un proyecto y habilitá la Google Drive API.</li>
        <li>Configurá la pantalla de consentimiento como External.</li>
        <li>Creá un OAuth client de tipo “Desktop app”.</li>
        <li>Publicá la app (“Publish app”). En modo “Testing” el acceso vence a los 7 días.</li>
      </ol>

      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-72 flex-1 flex-col gap-1 text-xs" style={{ color: 'var(--muted)' }}>
          Client ID
          <input
            className="rounded-md border px-3 py-2 font-mono text-xs"
            style={inputStyle}
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
          />
        </label>
        <label className="flex min-w-56 flex-col gap-1 text-xs" style={{ color: 'var(--muted)' }}>
          Client secret
          <input
            type="password"
            className="rounded-md border px-3 py-2 font-mono text-xs"
            style={inputStyle}
            placeholder={status?.configured ? 'guardado' : ''}
            value={clientSecret}
            onChange={(e) => setClientSecret(e.target.value)}
          />
        </label>
        <Button
          size="sm"
          className="rounded-full px-4"
          style={primaryPillStyle}
          isDisabled={busy || !clientId.trim() || !clientSecret.trim()}
          onPress={() => void run(() => saveDriveOAuthClient({ clientId, clientSecret }))}
        >
          Guardar
        </Button>
        {status?.configured && (
          <Button
            size="sm"
            variant="ghost"
            className="rounded-full px-3"
            isDisabled={busy}
            onPress={() => {
              if (window.confirm('¿Quitar el client ID propio? Las cuentas ya conectadas siguen como están.')) {
                void run(clearDriveOAuthClient);
              }
            }}
          >
            Quitar
          </Button>
        )}
      </div>

      {error && (
        <p className="mt-2 text-sm" style={{ color: 'var(--danger)' }}>
          {error}
        </p>
      )}

      {status?.configured && pending.length > 0 && (
        <div className="mt-3 text-sm" style={{ color: 'var(--warning)' }}>
          Todavía usan el client compartido. Reconectá cada una:
          <ul className="list-disc pl-5">
            {pending.map((c) => (
              <li key={c.label}>{c.label}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
