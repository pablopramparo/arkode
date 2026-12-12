import type { SettingsRepo } from '../db/repositories/settingsRepo.js';
import type { SecretStore } from '../secrets/types.js';
import type { RcloneDriveConfig } from './types.js';

/**
 * The operator's own Google OAuth app, used by every Google Drive connection
 * (off-site replication, .arkvault destinations and Pocket) instead of
 * rclone's shared one.
 *
 * A refresh token only works with the client that issued it, so each
 * connection's RcloneDriveConfig keeps its own copy of the client it was
 * authorized with. Changing or clearing this setting therefore never breaks an
 * existing connection; it applies from the next authorization on.
 */
export const DRIVE_OAUTH_CLIENT_ID_KEY = 'googleOAuthClientId';
export const DRIVE_OAUTH_CLIENT_SECRET_REF = 'google-oauth:client-secret';

export interface DriveOAuthClient {
  clientId: string;
  clientSecret: string;
}

export interface DriveOAuthClientDeps {
  settingsRepo: SettingsRepo;
  secretStore: SecretStore;
}

export function getDriveOAuthClient(deps: DriveOAuthClientDeps): DriveOAuthClient | null {
  const clientId = deps.settingsRepo.get(DRIVE_OAUTH_CLIENT_ID_KEY);
  const clientSecret = deps.secretStore.get(DRIVE_OAUTH_CLIENT_SECRET_REF);
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function setDriveOAuthClient(deps: DriveOAuthClientDeps, client: DriveOAuthClient): void {
  const clientId = client.clientId.trim();
  const clientSecret = client.clientSecret.trim();
  if (!clientId || !clientSecret) throw new Error('Client ID y client secret son obligatorios.');
  // Both end up in a generated rclone.conf / argv, so no whitespace or line breaks.
  if (/\s/.test(clientId) || /\s/.test(clientSecret)) {
    throw new Error('El client ID y el client secret no pueden contener espacios.');
  }
  deps.secretStore.set(DRIVE_OAUTH_CLIENT_SECRET_REF, clientSecret);
  deps.settingsRepo.set(DRIVE_OAUTH_CLIENT_ID_KEY, clientId);
}

export function clearDriveOAuthClient(deps: DriveOAuthClientDeps): void {
  deps.settingsRepo.set(DRIVE_OAUTH_CLIENT_ID_KEY, '');
  deps.secretStore.delete(DRIVE_OAUTH_CLIENT_SECRET_REF);
}

/**
 * The config to store for a freshly obtained token. `explicit` (CLI flags or a
 * request body) wins over the saved client.
 */
export function buildDriveConfig(
  deps: DriveOAuthClientDeps,
  token: string,
  explicit?: Partial<DriveOAuthClient>
): RcloneDriveConfig {
  const client =
    explicit?.clientId && explicit.clientSecret
      ? { clientId: explicit.clientId, clientSecret: explicit.clientSecret }
      : getDriveOAuthClient(deps);
  return client ? { token, ...client } : { token };
}
