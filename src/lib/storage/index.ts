import { promises as fs } from 'node:fs';
import path from 'node:path';

/** Port for object storage. Implement with S3/R2/GCS without touching business code. */
export interface StorageProvider {
  save(key: string, data: Buffer): Promise<void>;
  read(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

const root = () => path.resolve(process.env.STORAGE_DIR || '.storage');

function resolveKey(key: string): string {
  // Keys are server-generated UUIDs; reject anything else to rule out path traversal.
  if (!/^[a-f0-9-]{36}$/.test(key)) throw new Error('Invalid storage key');
  return path.join(root(), key);
}

const localDisk: StorageProvider = {
  async save(key, data) {
    await fs.mkdir(root(), { recursive: true });
    await fs.writeFile(resolveKey(key), data, { flag: 'wx' });
  },
  read: (key) => fs.readFile(resolveKey(key)),
  remove: (key) => fs.rm(resolveKey(key), { force: true }),
};

export const storage: StorageProvider = localDisk;
