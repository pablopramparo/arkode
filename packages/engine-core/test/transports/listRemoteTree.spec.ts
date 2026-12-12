import { describe, expect, it } from 'vitest';
import { FileType } from 'basic-ftp';
import { listRemoteTreeRecursive as listSftp } from '../../src/transports/sftpAdapter.js';
import { listRemoteTreeRecursive as listFtp } from '../../src/transports/ftpAdapter.js';

// A real production tree (~124k files under one subfolder) overflowed the stack.
const FILE_COUNT = 200_000;
const names = Array.from({ length: FILE_COUNT }, (_, i) => `f${i}.jpg`);

describe('recursive remote listing with a very large subfolder', () => {
  it('sftp', async () => {
    const client = {
      list: async (dir: string) =>
        dir === '/root'
          ? [{ type: 'd', name: 'sub', size: 0, modifyTime: 0 }]
          : names.map((name) => ({ type: '-', name, size: 1, modifyTime: 0 })),
    };
    const result = await listSftp(client as never, '/root', '/root', '');
    expect(result).toHaveLength(FILE_COUNT);
    expect(result[0]?.relativePath).toBe('sub/f0.jpg');
  });

  it('ftp', async () => {
    const client = {
      list: async (dir: string) =>
        dir === '/root'
          ? [{ type: FileType.Directory, name: 'sub', size: 0 }]
          : names.map((name) => ({ type: FileType.File, name, size: 1 })),
    };
    const result = await listFtp(client as never, '/root', '');
    expect(result).toHaveLength(FILE_COUNT);
    expect(result[0]?.relativePath).toBe('sub/f0.jpg');
  });
});
