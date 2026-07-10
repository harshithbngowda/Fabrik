import { MongoClient } from 'mongodb';

export async function pingMongo(): Promise<boolean> {
  const host = process.env.MONGO_HOST ?? 'localhost';
  const port = process.env.MONGO_PORT ?? '27017';
  const user = process.env.MONGO_USER ?? 'fabrik';
  const password = process.env.MONGO_PASSWORD ?? 'fabriksecret';
  const dbName = process.env.MONGO_DB ?? 'fabrikdb';

  const uri = user && password
    ? `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${dbName}?authSource=admin`
    : `mongodb://${host}:${port}/${dbName}`;

  const client = new MongoClient(uri, {
    connectTimeoutMS: 3000,
    serverSelectionTimeoutMS: 3000,
  });

  try {
    await client.connect();
    await client.db(dbName).admin().ping();
    return true;
  } catch (err: any) {
    console.error('[mongo-health] connection or ping failed:', err.message);
    return false;
  } finally {
    try {
      await client.close();
    } catch {
      // ignore
    }
  }
}
