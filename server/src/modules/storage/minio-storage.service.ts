import { Client } from 'minio';
import type { BlobStorage } from './storage.interface';

const bucketName = process.env.MINIO_BUCKET ?? 'fabrik-sandbox';

export class MinioStorageService implements BlobStorage {
  private client: Client;
  private initialized = false;

  constructor() {
    this.client = new Client({
      endPoint:  process.env.MINIO_ENDPOINT ?? 'localhost',
      port:      parseInt(process.env.MINIO_PORT ?? '9000', 10),
      useSSL:    process.env.MINIO_USE_SSL === 'true',
      accessKey: process.env.MINIO_ACCESS_KEY ?? 'minioadmin',
      secretKey: process.env.MINIO_SECRET_KEY ?? 'minioadmin_secret',
    });
  }

  private async ensureBucket(): Promise<void> {
    if (this.initialized) return;
    try {
      const exists = await this.client.bucketExists(bucketName);
      if (!exists) {
        await this.client.makeBucket(bucketName);
        console.log(`[storage] Created bucket: ${bucketName}`);
      }
      this.initialized = true;
    } catch (err) {
      console.error(`[storage] Failed to ensure bucket ${bucketName}:`, err);
      throw err;
    }
  }

  async put(key: string, data: Buffer, contentType: string): Promise<void> {
    await this.ensureBucket();
    await this.client.putObject(bucketName, key, data, data.length, {
      'content-type': contentType,
    });
  }

  async get(key: string): Promise<{ data: Buffer; contentType: string } | null> {
    await this.ensureBucket();
    try {
      const stream = await this.client.getObject(bucketName, key);
      const chunks: Buffer[] = [];
      for await (const chunk of stream) {
        chunks.push(Buffer.from(chunk));
      }
      const stat = await this.client.statObject(bucketName, key);
      
      // MinIO metadata keys are often returned in lowercase or custom metadata fields
      const contentType = (stat as any).metaData?.['content-type'] || (stat as any).contentType || 'application/octet-stream';

      return {
        data: Buffer.concat(chunks),
        contentType,
      };
    } catch (err: any) {
      if (err.code === 'NoSuchKey' || err.code === 'NotFound') return null;
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    await this.ensureBucket();
    await this.client.removeObject(bucketName, key);
  }

  async ping(): Promise<boolean> {
    try {
      // Probing connectivity by listing buckets or checking bucket existence.
      // We check bucketExists because it requires minimal permissions and validates credentials + network.
      await this.client.bucketExists(bucketName);
      return true;
    } catch {
      return false;
    }
  }
}

export const storageService = new MinioStorageService();
