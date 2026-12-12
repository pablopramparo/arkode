import { getApiBase } from './apiBase';

export interface DriveConnectionSummary {
  label: string;
  connected: boolean;
  usesOwnClient: boolean;
}

export interface DriveOAuthClientStatus {
  configured: boolean;
  clientId: string | null;
  connections: DriveConnectionSummary[];
}

export interface DriveOAuthClient {
  clientId: string;
  clientSecret: string;
}

async function handleJson<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed: ${res.status}`);
  return body as T;
}

export async function fetchDriveOAuthClientStatus(): Promise<DriveOAuthClientStatus> {
  return handleJson(await fetch(`${getApiBase()}/drive-oauth-client`));
}

/** Null when no own client is configured. Needed to run `rclone authorize` from the app. */
export async function fetchDriveOAuthClient(): Promise<DriveOAuthClient | null> {
  const body = await handleJson<{ client: DriveOAuthClient | null }>(
    await fetch(`${getApiBase()}/drive-oauth-client/credentials`)
  );
  return body.client;
}

export async function saveDriveOAuthClient(client: DriveOAuthClient): Promise<DriveOAuthClientStatus> {
  return handleJson(
    await fetch(`${getApiBase()}/drive-oauth-client`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(client),
    })
  );
}

export async function clearDriveOAuthClient(): Promise<DriveOAuthClientStatus> {
  return handleJson(await fetch(`${getApiBase()}/drive-oauth-client/remove`, { method: 'POST' }));
}
