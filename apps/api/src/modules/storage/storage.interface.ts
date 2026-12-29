export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');

export interface StoredFileResult {
  storageKey: string;
  size: number;
  checksum: string;
}

export interface StorageProvider {
  save(key: string, buffer: Buffer): Promise<StoredFileResult>;
  read(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}
