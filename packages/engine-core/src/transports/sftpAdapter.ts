import SftpClient from 'ssh2-sftp-client';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { resolvePrivateKeyMaterial } from './privateKeyMaterial.js';
import type { KnownHostsRepo } from '../db/repositories/knownHostsRepo.js';
import type { SecretStore } from '../secrets/types.js';
import type { Transport } from '../types.js';
import { buildHostVerifier, describeUnknownHostError } from './hostKeyVerification.js';
import { HashingProgressTransform } from './hashingProgressTransform.js';
import type {
  SftpAdapter,
  SftpTransportConfig,
  RemoteFile,
  RemoteTreeEntry,
  DownloadResult,
  DownloadOptions,
  ConnectionTestResult,
} from './types.js';

/**
 * Manual recursion — ssh2-sftp-client has no built-in recursive walker.
 * client.list() entries use `.type`: 'd' for directory, '-' for a regular
 * file, 'l' for a symlink (skipped, not followed — a conservative default
 * that avoids any cycle risk, not an oversight). relativePath is always
 * POSIX-style (forward slashes), matching how SFTP paths work regardless of
 * the remote host's own OS.
 */
export async function listRemoteTreeRecursive(
  client: SftpClient,
  remoteRootDir: string,
  currentDir: string,
  relativePrefix: string
): Promise<RemoteTreeEntry[]> {
  const entries = await client.list(currentDir);
  const results: RemoteTreeEntry[] = [];
  for (const entry of entries) {
    const relativePath = relativePrefix ? `${relativePrefix}/${entry.name}` : entry.name;
    if (entry.type === 'd') {
      const subEntries = await listRemoteTreeRecursive(client, remoteRootDir, `${currentDir}/${entry.name}`, relativePath);
      // Never `results.push(...subEntries)`: each element becomes a call argument,
      // and a subtree of ~120k files overflows the stack.
      for (const sub of subEntries) results.push(sub);
    } else if (entry.type === '-') {
      results.push({ relativePath, size: entry.size, modifiedAt: new Date(entry.modifyTime) });
    }
    // 'l' (symlink) and anything else: skipped.
  }
  return results;
}

export function createSftpAdapter(config: SftpTransportConfig, knownHosts: KnownHostsRepo): SftpAdapter {
  // ssh2-sftp-client's default `error` callback logs low-level socket
  // events (e.g. ECONNRESET on a normal teardown) straight to console.error.
  // Those are expected noise around disconnect, not operational failures —
  // callers surface real failures via rejected promises, so this is a no-op.
  const client = new SftpClient(undefined, { error: () => {} });
  let connected = false;
  let lastUnknownHost: { keyType: string; fingerprintSha256: string; previousFingerprintSha256?: string } | undefined;

  return {
    kind: 'sftp',

    async connect() {
      lastUnknownHost = undefined;
      const privateKey = await resolvePrivateKeyMaterial(config);
      try {
        await client.connect({
          host: config.host,
          port: config.port,
          username: config.username,
          privateKey,
          passphrase: config.passphrase,
          hostVerifier: buildHostVerifier(
            config.host,
            config.port,
            knownHosts,
            config.knownHostFingerprint,
            config.onUnknownHost,
            (presented) => (lastUnknownHost = presented)
          ),
        });
      } catch (err) {
        // See sshAdapter.ts's connect() for why: lastUnknownHost being set
        // here means host verification was specifically the failure reason.
        if (lastUnknownHost) throw new Error(describeUnknownHostError(lastUnknownHost));
        throw err;
      }
      connected = true;
    },

    async disconnect() {
      if (!connected) return;
      await client.end();
      connected = false;
    },

    async testConnection(): Promise<ConnectionTestResult> {
      const startedAt = Date.now();
      try {
        await this.connect();
        // Not a real task's configured directory (that's task-level now, see
        // SftpTransportConfig's note) -- '.' just proves connectivity+auth,
        // same as this method has always done for a caller with no specific
        // path to check (e.g. Conexiones' plain "Probar conexión").
        await client.list(config.remotePath ?? '.');
        await this.disconnect();
        return { ok: true, message: 'Connection succeeded.', latencyMs: Date.now() - startedAt };
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : String(err), unknownHost: lastUnknownHost };
      }
    },

    async listRemoteFiles(remoteDir: string, pattern?: RegExp): Promise<RemoteFile[]> {
      const entries = await client.list(remoteDir);
      const baseDir = remoteDir.replace(/\/$/, '');
      return entries
        .filter((entry) => entry.type === '-')
        .filter((entry) => !pattern || pattern.test(entry.name))
        .map((entry) => ({
          remotePath: `${baseDir}/${entry.name}`,
          fileName: entry.name,
          size: entry.size,
          modifiedAt: new Date(entry.modifyTime),
        }));
    },

    async listRemoteTree(remoteDir: string): Promise<RemoteTreeEntry[]> {
      const baseDir = remoteDir.replace(/\/$/, '');
      return listRemoteTreeRecursive(client, baseDir, baseDir, '');
    },

    async downloadFile(
      remote: RemoteFile,
      localTempPath: string,
      opts?: DownloadOptions
    ): Promise<DownloadResult> {
      const readStream = client.createReadStream(remote.remotePath);
      const hasher = new HashingProgressTransform(remote.size, opts?.onProgress);
      const writeStream = createWriteStream(localTempPath);
      await pipeline(readStream, hasher, writeStream, opts?.signal ? { signal: opts.signal } : {});
      return { bytesTransferred: hasher.bytesTransferred, sha256: hasher.digestHex() };
    },
  };
}

/**
 * Maps a `transports` row + resolved secret into an SftpAdapter. Shared by
 * the fetch_existing strategy executor and any ad-hoc "test connection"
 * caller (e.g. the CLI), so the transport -> adapter config mapping exists
 * in exactly one place.
 */
export function createSftpAdapterFromTransport(
  transport: Transport,
  secretStore: SecretStore,
  knownHosts: KnownHostsRepo,
  onUnknownHost?: (presented: { keyType: string; fingerprintSha256: string }) => Promise<boolean>
): SftpAdapter {
  if (transport.type !== 'sftp') {
    throw new Error(`Expected an sftp transport, got "${transport.type}".`);
  }
  if (!transport.privateKeyPath) {
    throw new Error('SFTP transport is missing privateKeyPath.');
  }

  const passphrase = transport.passphraseSecretRef
    ? (secretStore.get(transport.passphraseSecretRef) ?? undefined)
    : undefined;

  return createSftpAdapter(
    {
      host: transport.host,
      port: transport.port,
      username: transport.username,
      privateKeyPath: transport.privateKeyPath,
      passphrase,
      knownHostFingerprint: transport.knownHostFingerprint ?? undefined,
      onUnknownHost,
    },
    knownHosts
  );
}
