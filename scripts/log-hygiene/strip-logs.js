const fs = require('fs');
const path = require('path');
const { Client } = require('minio');
const dotenv = require('dotenv');

// Load env configurations from project root
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const bucketName = process.env.MINIO_BUCKET ?? 'fabrik-sandbox';

// Parse arguments
const args = {};
process.argv.forEach(val => {
  if (val.startsWith('--')) {
    const parts = val.substring(2).split('=');
    args[parts[0]] = parts[1];
  }
});

const mode = args.mode;
const target = args.target;

// Validation (L-07)
if (!mode || (mode !== 'staging' && mode !== 'production')) {
  console.error('Usage: node strip-logs.js --mode=[staging|production] --target=[directory]');
  process.exit(1);
}

// Validation (L-06)
if (!target || !fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
  console.error(`Error: Target directory does not exist or is not a directory: "${target}"`);
  process.exit(1);
}

// Read staging config
let keepLogsIn = [];
if (mode === 'staging') {
  try {
    const configPath = path.resolve(__dirname, 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    keepLogsIn = config.staging.keep_logs_in || [];
  } catch (err) {
    console.error('Warning: Failed to load config.json for staging, treating all files as non-whitelisted:', err.message);
  }
}

// Scanner to strip console calls (idempotent, no AST)
function stripConsoleCalls(content, methodsToStrip) {
  let modified = false;
  let removedLogs = [];

  let i = 0;
  while (i < content.length) {
    const slice = content.slice(i);
    const match = slice.match(/^\bconsole\.(log|warn|debug|error)\b/);
    if (!match) {
      i++;
      continue;
    }

    const method = match[1];
    if (!methodsToStrip.includes(method)) {
      i += match[0].length;
      continue;
    }

    const startIdx = i;
    let searchIdx = startIdx + match[0].length;
    while (searchIdx < content.length && content[searchIdx] !== '(') {
      searchIdx++;
    }

    if (searchIdx >= content.length) {
      i++;
      continue;
    }

    let parenCount = 1;
    let quote = null;
    let escaped = false;
    let endIdx = searchIdx + 1;

    while (endIdx < content.length && parenCount > 0) {
      const char = content[endIdx];

      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (quote) {
        if (char === quote) {
          quote = null;
        }
      } else if (char === '"' || char === "'" || char === '`') {
        quote = char;
      } else if (char === '(') {
        parenCount++;
      } else if (char === ')') {
        parenCount--;
      }
      endIdx++;
    }

    if (parenCount === 0) {
      // Find semicolon and trailing whitespace up to next newline or non-whitespace
      let finalEnd = endIdx;
      while (finalEnd < content.length) {
        const nextChar = content[finalEnd];
        if (nextChar === ';') {
          finalEnd++;
          break;
        } else if (/\s/.test(nextChar)) {
          // If we reach a newline, we can stop
          if (nextChar === '\n') {
            break;
          }
          finalEnd++;
        } else {
          break;
        }
      }

      const rawCall = content.slice(startIdx, endIdx);
      const lineNumber = content.slice(0, startIdx).split('\n').length;
      
      removedLogs.push({ line: lineNumber, call: rawCall.trim() });

      content = content.slice(0, startIdx) + content.slice(finalEnd);
      modified = true;
    } else {
      i++;
    }
  }

  return { content, modified, removedLogs };
}

// Find files recursively
function getFiles(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  list.forEach(file => {
    const fullPath = path.resolve(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat && stat.isDirectory()) {
      results = results.concat(getFiles(fullPath));
    } else {
      const ext = path.extname(file);
      if (['.ts', '.tsx', '.js', '.jsx'].includes(ext)) {
        results.push(fullPath);
      }
    }
  });
  return results;
}

const files = getFiles(target);
const methodsToStrip = mode === 'production' 
  ? ['log', 'warn', 'debug', 'error']
  : ['log'];

let runSummary = `=== Log Hygiene Run Summary (${mode.toUpperCase()}) ===\n`;
runSummary += `Date: ${new Date().toISOString()}\n`;
runSummary += `Target: ${target}\n\n`;

let totalRemoved = 0;

files.forEach(file => {
  // Normalize path relative to client/ to match config.json paths (e.g. src/App.tsx)
  // Our target is client/src (or client)
  const relativePath = path.relative(path.resolve(target, '..'), file).replace(/\\/g, '/');
  
  if (mode === 'staging' && keepLogsIn.includes(relativePath)) {
    const msg = `Skipped whitelisted file: ${relativePath}`;
    console.log(msg);
    runSummary += msg + '\n';
    return;
  }

  const content = fs.readFileSync(file, 'utf8');
  const { content: cleanContent, modified, removedLogs } = stripConsoleCalls(content, methodsToStrip);

  if (modified) {
    fs.writeFileSync(file, cleanContent, 'utf8');
    const msg = `Processed: ${relativePath} -> Removed ${removedLogs.length} console calls.`;
    console.log(msg);
    runSummary += msg + '\n';
    removedLogs.forEach(log => {
      runSummary += `  Line ${log.line}: ${log.call}\n`;
    });
    totalRemoved += removedLogs.length;
  } else {
    const msg = `Processed: ${relativePath} -> No console calls removed (idempotent).`;
    console.log(msg);
    runSummary += msg + '\n';
  }
});

runSummary += `\nTotal console calls removed: ${totalRemoved}\n`;

// Upload log to MinIO (L-04)
async function uploadSummaryToMinIO() {
  const minioClient = new Client({
    endPoint:  process.env.MINIO_ENDPOINT ?? 'localhost',
    port:      parseInt(process.env.MINIO_PORT ?? '9000', 10),
    useSSL:    process.env.MINIO_USE_SSL === 'true',
    accessKey: process.env.MINIO_ACCESS_KEY ?? 'minioadmin',
    secretKey: process.env.MINIO_SECRET_KEY ?? 'minioadmin_secret',
  });

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const key = `logs/hygiene/${mode}-${timestamp}.log`;

  try {
    // Check if bucket exists
    const exists = await minioClient.bucketExists(bucketName);
    if (!exists) {
      await minioClient.makeBucket(bucketName);
    }

    const buffer = Buffer.from(runSummary, 'utf8');
    await minioClient.putObject(bucketName, key, buffer, buffer.length, {
      'content-type': 'text/plain',
    });
    console.log(`\nSuccessfully uploaded hygiene log to MinIO: ${key}`);
  } catch (err) {
    console.error('\nFailed to upload hygiene log to MinIO:', err);
    process.exit(1);
  }
}

uploadSummaryToMinIO().catch(err => {
  console.error(err);
  process.exit(1);
});
