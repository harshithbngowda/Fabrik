const fs = require('fs');
const path = require('path');
const { Client } = require('minio');
const dotenv = require('dotenv');

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const bucketName = process.env.MINIO_BUCKET ?? 'fabrik-sandbox';
const filePath = process.argv[2];
const s3Key = process.argv[3];

if (!filePath || !s3Key) {
  console.error('Usage: node upload.js <local_file_path> <s3_key>');
  process.exit(1);
}

if (!fs.existsSync(filePath)) {
  console.error(`Error: Local file does not exist: "${filePath}"`);
  process.exit(1);
}

const minioClient = new Client({
  endPoint:  process.env.MINIO_ENDPOINT ?? 'localhost',
  port:      parseInt(process.env.MINIO_PORT ?? '9000', 10),
  useSSL:    process.env.MINIO_USE_SSL === 'true',
  accessKey: process.env.MINIO_ACCESS_KEY ?? 'minioadmin',
  secretKey: process.env.MINIO_SECRET_KEY ?? 'minioadmin_secret',
});

async function run() {
  try {
    const exists = await minioClient.bucketExists(bucketName);
    if (!exists) {
      await minioClient.makeBucket(bucketName);
    }
    await minioClient.fPutObject(bucketName, s3Key, filePath);
    console.log(`Successfully uploaded ${filePath} to S3 as "${s3Key}"`);
  } catch (err) {
    console.error('S3 Upload Error:', err.message);
    process.exit(1);
  }
}

run();
