import { Injectable, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import { StorageProvider, StoredFileResult } from './storage.interface';

@Injectable()
export class LocalStorageProvider implements StorageProvider {
  private readonly baseDir: string;

  constructor(configService: ConfigService) {
    const configuredPath = configService.get<string>('STORAGE_LOCAL_PATH', './storage');
    this.baseDir = path.resolve(process.cwd(), configuredPath);
  }

  private resolveSafePath(storageKey: string): string {
    const normalizedKey = storageKey.replace(/^\/+/, '');
    const targetPath = path.resolve(this.baseDir, normalizedKey);
    const relative = path.relative(this.baseDir, targetPath);

    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new InternalServerErrorException('Invalid storage key path');
    }

    return targetPath;
  }

  async save(key: string, buffer: Buffer): Promise<StoredFileResult> {
    const targetPath = this.resolveSafePath(key);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, buffer);

    const checksum = crypto.createHash('sha256').update(buffer).digest('hex');
    return {
      storageKey: key,
      size: buffer.byteLength,
      checksum,
    };
  }

  async read(key: string): Promise<Buffer> {
    const targetPath = this.resolveSafePath(key);
    try {
      return await fs.readFile(targetPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new NotFoundException('Stored document file not found');
      }
      throw new InternalServerErrorException('Failed to read stored document file');
    }
  }

  async delete(key: string): Promise<void> {
    const targetPath = this.resolveSafePath(key);
    try {
      await fs.unlink(targetPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw new InternalServerErrorException('Failed to delete stored document file');
      }
    }
  }

  async exists(key: string): Promise<boolean> {
    const targetPath = this.resolveSafePath(key);
    try {
      await fs.access(targetPath);
      return true;
    } catch {
      return false;
    }
  }
}
