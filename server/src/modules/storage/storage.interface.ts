export interface BlobStorage {
  /** Upload an object with a specific key and content type */
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  
  /** Retrieve an object by its key. Returns the buffer and content type, or null if not found */
  get(key: string): Promise<{ data: Buffer; contentType: string } | null>;
  
  /** Delete an object by its key */
  delete(key: string): Promise<void>;
  
  /** Ping the storage service to verify live connectivity */
  ping(): Promise<boolean>;
}
