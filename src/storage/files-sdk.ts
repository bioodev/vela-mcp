import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import type { Files } from 'files-sdk';

interface ChartMeta {
  symbol?: string;
  timeframe?: string;
  indicatorName?: string;
}

type Backend = 'local' | 'r2' | 's3' | 'gcs';

const env = (name: string): string | undefined => process.env[name] || undefined;

function required(name: string): string {
  const value = env(name);
  if (!value) throw new Error(`${name} is required when STORAGE_BACKEND=${process.env.STORAGE_BACKEND}`);
  return value;
}

const urlExpiresIn = () => parseInt(process.env.STORAGE_URL_EXPIRES_IN ?? '3600', 10);

// Crea el cliente files-sdk del backend elegido. R2 y S3 usan el motor `fetch`
// (SigV4 vía aws4fetch, sin @aws-sdk/*). GCS necesita `@google-cloud/storage` instalado.
async function createFiles(backend: Exclude<Backend, 'local'>): Promise<Files> {
  const { Files } = await import('files-sdk');

  switch (backend) {
    case 'r2': {
      const { r2 } = await import('files-sdk/r2');
      return new Files({
        adapter: r2({
          client: 'fetch',
          bucket: required('R2_BUCKET_NAME'),
          // R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY los lee el adapter del entorno
          endpoint: env('R2_ENDPOINT'),
          publicBaseUrl: env('R2_PUBLIC_URL'),
          defaultUrlExpiresIn: urlExpiresIn(),
        }),
      });
    }
    case 's3': {
      const { s3Fetch } = await import('files-sdk/s3-fetch');
      const region = env('AWS_REGION') ?? 'us-east-1';
      return new Files({
        adapter: s3Fetch({
          bucket: required('S3_BUCKET'),
          endpoint: env('S3_ENDPOINT') ?? `https://s3.${region}.amazonaws.com`,
          region,
          // AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY los lee el adapter del entorno
          forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
          publicBaseUrl: env('S3_PUBLIC_URL'),
          defaultUrlExpiresIn: urlExpiresIn(),
        }),
      });
    }
    case 'gcs': {
      const { gcs } = await import('files-sdk/gcs').catch(() => {
        throw new Error('STORAGE_BACKEND=gcs requires @google-cloud/storage: pnpm add @google-cloud/storage');
      });
      return new Files({
        adapter: gcs({
          bucket: required('GCS_BUCKET'),
          projectId: env('GCS_PROJECT_ID'),
          keyFilename: env('GCS_KEY_FILE'),
          publicBaseUrl: env('GCS_PUBLIC_URL'),
          defaultUrlExpiresIn: urlExpiresIn(),
        }),
      });
    }
  }
}

let files: Promise<Files> | undefined;

// Guarda una imagen de chart y retorna la ruta local (local) o una URL (cloud).
// En cloud la URL es `${*_PUBLIC_URL}/charts/<id>.<ext>` si hay URL pública configurada,
// o una URL firmada que expira tras STORAGE_URL_EXPIRES_IN segundos.
export async function saveChart(
  chartId: string,
  buffer: Buffer,
  format: 'png' | 'jpg',
  _meta: ChartMeta,
): Promise<string> {
  const backend = (process.env.STORAGE_BACKEND ?? 'local') as Backend;
  const filename = `${chartId}.${format}`;

  if (backend === 'local') {
    const dir = process.env.STORAGE_PATH ?? './charts';
    await mkdir(dir, { recursive: true });
    const filePath = join(dir, filename);
    await writeFile(filePath, buffer);
    return filePath;
  }

  if (!['r2', 's3', 'gcs'].includes(backend)) {
    throw new Error(`Unknown STORAGE_BACKEND="${backend}". Use local, r2, s3 or gcs.`);
  }

  files ??= createFiles(backend);
  // Si la inicialización falla (config incompleta), no cachear el error
  const client = await files.catch(err => { files = undefined; throw err; });

  const key = `charts/${filename}`;
  await client.upload(key, new Uint8Array(buffer), {
    contentType: format === 'png' ? 'image/png' : 'image/jpeg',
  });
  return client.url(key);
}
