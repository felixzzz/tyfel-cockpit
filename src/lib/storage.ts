import fs from 'fs';
import path from 'path';
import { getRawReportsWriteDir } from '@/db/pg-client';

export interface StoredReportResult {
  storageBackend: 'supabase' | 'local';
  storagePath: string;
}

const DEFAULT_BUCKET = 'raw-reports';

export function getSupabaseStorageConfig(): {
  url: string;
  serviceRoleKey: string;
  bucket: string;
} | null {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const bucket = process.env.SUPABASE_RAW_BUCKET || DEFAULT_BUCKET;
  if (!url || !serviceRoleKey) return null;
  return { url, serviceRoleKey, bucket };
}

/**
 * Builds a deterministic object key: `<fileType>/<YYYY-MM>/<canonicalName>`
 */
export function buildRawReportStorageKey(
  fileType: string,
  canonicalName: string,
  referenceDate?: string | null
): string {
  const ym =
    referenceDate && /^\d{4}-\d{2}/.test(referenceDate)
      ? referenceDate.slice(0, 7)
      : new Date().toISOString().slice(0, 7);
  const safeType = (fileType || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeName = path.basename(canonicalName).replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${safeType}/${ym}/${safeName}`;
}

/**
 * Uploads a raw report buffer to Supabase Storage (private bucket) using the REST API.
 * Falls back to local disk (`getRawReportsWriteDir()`) when Supabase Storage env vars are absent.
 */
export async function uploadRawReport(
  storageKey: string,
  content: Buffer,
  contentType = 'text/csv; charset=utf-8'
): Promise<StoredReportResult> {
  const cfg = getSupabaseStorageConfig();
  if (cfg) {
    const endpoint = `${cfg.url}/storage/v1/object/${encodeURIComponent(cfg.bucket)}/${storageKey}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.serviceRoleKey}`,
        apikey: cfg.serviceRoleKey,
        'Content-Type': contentType,
        'x-upsert': 'true',
      },
      body: new Uint8Array(content),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Supabase Storage upload failed (${res.status}): ${errText}`);
    }

    return {
      storageBackend: 'supabase',
      storagePath: `${cfg.bucket}/${storageKey}`,
    };
  }

  // Local fallback for dev without Supabase Storage configured
  const writeDir = getRawReportsWriteDir();
  const targetPath = path.join(writeDir, path.basename(storageKey));
  const parentDir = path.dirname(targetPath);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }
  fs.writeFileSync(targetPath, content);

  return {
    storageBackend: 'local',
    storagePath: targetPath,
  };
}

/**
 * Generates a short-lived signed download URL for a file stored in Supabase Storage.
 * Returns null when using local storage or if signing fails.
 */
export async function getRawReportSignedUrl(
  storagePath: string,
  expiresInSeconds = 300
): Promise<string | null> {
  const cfg = getSupabaseStorageConfig();
  if (!cfg || !storagePath.startsWith(`${cfg.bucket}/`)) return null;

  const objectKey = storagePath.slice(cfg.bucket.length + 1);
  const endpoint = `${cfg.url}/storage/v1/object/sign/${encodeURIComponent(cfg.bucket)}/${objectKey}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.serviceRoleKey}`,
      apikey: cfg.serviceRoleKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ expiresIn: expiresInSeconds }),
  });

  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as { signedURL?: string } | null;
  if (!data?.signedURL) return null;
  return data.signedURL.startsWith('http') ? data.signedURL : `${cfg.url}/storage/v1${data.signedURL}`;
}
