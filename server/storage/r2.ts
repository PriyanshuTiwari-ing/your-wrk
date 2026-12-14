import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getEnv } from "@/env";

/**
 * Cloudflare R2 through its S3-compatible API. The browser uploads straight to R2 with a short-lived signed URL,
 * and the server then reads the object back to verify it: nothing the browser declares is trusted. Credentials
 * come from getEnv() only and never reach the client.
 */

export const PRESIGN_EXPIRES_SECONDS = 120;
const REQUEST_TIMEOUT_MS = 10_000;

let client: { key: string; s3: S3Client } | undefined;

function r2(): S3Client {
  const env = getEnv();
  const key = `${env.R2_ACCOUNT_ID}:${env.R2_ACCESS_KEY_ID}`;
  if (client?.key !== key) {
    client = {
      key,
      s3: new S3Client({
        region: "auto",
        endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
      }),
    };
  }
  return client.s3;
}

const abort = () => ({ abortSignal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
const isMissing = (error: unknown) =>
  error instanceof S3ServiceException && (error.name === "NotFound" || error.name === "NoSuchKey" || error.$metadata.httpStatusCode === 404);

/** A URL the browser can PUT the file to, valid for two minutes, for exactly this key and content type. */
export function presignPut(input: { key: string; contentType: string; contentLength: number }): Promise<string> {
  return getSignedUrl(
    r2(),
    new PutObjectCommand({
      Bucket: getEnv().R2_BUCKET,
      Key: input.key,
      ContentType: input.contentType,
      ContentLength: input.contentLength,
    }),
    { expiresIn: PRESIGN_EXPIRES_SECONDS },
  );
}

/** The stored size and content type, or null when there is no such object. */
export async function headObject(key: string): Promise<{ size: number; contentType: string | undefined } | null> {
  try {
    const head = await r2().send(new HeadObjectCommand({ Bucket: getEnv().R2_BUCKET, Key: key }), abort());
    return { size: head.ContentLength ?? -1, contentType: head.ContentType };
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/** The whole object. Call it only after `headObject` has shown the size is within the limit. */
export async function readObject(key: string): Promise<Uint8Array | null> {
  try {
    const response = await r2().send(new GetObjectCommand({ Bucket: getEnv().R2_BUCKET, Key: key }), abort());
    return (await response.Body?.transformToByteArray()) ?? null;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

export async function deleteObject(key: string): Promise<void> {
  await r2().send(new DeleteObjectCommand({ Bucket: getEnv().R2_BUCKET, Key: key }), abort());
}

/** The public address of a stored object (R2_PUBLIC_BASE_URL is the bucket's public domain). */
export function publicUrl(key: string): string {
  return `${getEnv().R2_PUBLIC_BASE_URL.replace(/\/+$/, "")}/${key}`;
}
