import { describe, expect, it } from 'vitest';
import {
  buildDriveConfig,
  clearDriveOAuthClient,
  getDriveOAuthClient,
  setDriveOAuthClient,
} from '../../src/replication/driveOAuthClient.js';

function memoryDeps() {
  const settings = new Map<string, string>();
  const secrets = new Map<string, string>();
  return {
    settingsRepo: { get: (k: string) => settings.get(k) ?? null, set: (k: string, v: string) => void settings.set(k, v) },
    secretStore: {
      get: (k: string) => secrets.get(k) ?? null,
      set: (k: string, v: string) => void secrets.set(k, v),
      delete: (k: string) => void secrets.delete(k),
    },
  };
}

describe('driveOAuthClient', () => {
  it('stores only the token while no client is configured', () => {
    expect(buildDriveConfig(memoryDeps(), '{"t":1}')).toEqual({ token: '{"t":1}' });
  });

  it('records the saved client with a new token, trimmed', () => {
    const deps = memoryDeps();
    setDriveOAuthClient(deps, { clientId: ' id.apps.googleusercontent.com ', clientSecret: ' s3cret\n' });
    expect(buildDriveConfig(deps, 't')).toEqual({
      token: 't',
      clientId: 'id.apps.googleusercontent.com',
      clientSecret: 's3cret',
    });
  });

  it('prefers an explicit client over the saved one', () => {
    const deps = memoryDeps();
    setDriveOAuthClient(deps, { clientId: 'saved', clientSecret: 'a' });
    expect(buildDriveConfig(deps, 't', { clientId: 'flag', clientSecret: 'b' }).clientId).toBe('flag');
  });

  it('rejects blank or multi-line values', () => {
    const deps = memoryDeps();
    expect(() => setDriveOAuthClient(deps, { clientId: '', clientSecret: 'x' })).toThrow();
    expect(() => setDriveOAuthClient(deps, { clientId: 'a\nb', clientSecret: 'x' })).toThrow();
    expect(getDriveOAuthClient(deps)).toBeNull();
  });

  it('clear removes the client', () => {
    const deps = memoryDeps();
    setDriveOAuthClient(deps, { clientId: 'a', clientSecret: 'b' });
    clearDriveOAuthClient(deps);
    expect(getDriveOAuthClient(deps)).toBeNull();
  });
});
