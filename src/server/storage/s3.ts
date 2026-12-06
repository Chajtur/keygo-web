import "server-only";
import { createHash, createHmac } from "crypto";

type StorageConfig = { endpoint: URL; region: string; bucket: string; accessKey: string; secretKey: string };

function getConfig(): StorageConfig {
  const endpointValue = process.env.S3_ENDPOINT;
  const region = process.env.S3_REGION;
  const bucket = process.env.S3_BUCKET;
  const accessKey = process.env.S3_ACCESS_KEY_ID;
  const secretKey = process.env.S3_SECRET_ACCESS_KEY;
  if (!endpointValue || !region || !bucket || !accessKey || !secretKey) throw new Error("El almacenamiento de archivos S3 no está configurado.");
  const endpoint = new URL(endpointValue);
  if (endpoint.protocol !== "https:" && process.env.NODE_ENV === "production") throw new Error("El endpoint S3 debe usar HTTPS en producción.");
  return { endpoint, region, bucket, accessKey, secretKey };
}

export function isObjectStorageConfigured() {
  return Boolean(process.env.S3_ENDPOINT && process.env.S3_REGION && process.env.S3_BUCKET && process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY);
}

function hmac(key: Buffer | string, value: string) {
  return createHmac("sha256", key).update(value, "utf8").digest();
}

function digest(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function objectUrl(config: StorageConfig, key: string) {
  const url = new URL(config.endpoint);
  const prefix = url.pathname.replace(/\/$/, "");
  const encodedKey = key.split("/").map((part) => encodeURIComponent(part)).join("/");
  url.pathname = `${prefix}/${encodeURIComponent(config.bucket)}/${encodedKey}`;
  url.search = "";
  return url;
}

function authorization(config: StorageConfig, method: string, url: URL, payloadHash: string, contentType?: string) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const shortDate = amzDate.slice(0, 8);
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalHeaders = `host:${url.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const canonicalRequest = `${method}\n${url.pathname}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const scope = `${shortDate}/${config.region}/s3/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${digest(canonicalRequest)}`;
  const dateKey = hmac(`AWS4${config.secretKey}`, shortDate);
  const regionKey = hmac(dateKey, config.region);
  const serviceKey = hmac(regionKey, "s3");
  const signingKey = hmac(serviceKey, "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex");
  return {
    amzDate,
    payloadHash,
    authorization: `AWS4-HMAC-SHA256 Credential=${config.accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    contentType,
  };
}

export async function putObject(key: string, body: Buffer, contentType: string) {
  const config = getConfig();
  const url = objectUrl(config, key);
  const signed = authorization(config, "PUT", url, createHash("sha256").update(body).digest("hex"), contentType);
  const response = await fetch(url, { method: "PUT", headers: { Authorization: signed.authorization, "x-amz-date": signed.amzDate, "x-amz-content-sha256": signed.payloadHash, "Content-Type": contentType }, body: Uint8Array.from(body) });
  if (!response.ok) throw new Error(`No se pudo guardar el archivo en el almacenamiento (${response.status}).`);
}

export async function getObject(key: string) {
  const config = getConfig();
  const url = objectUrl(config, key);
  const emptyHash = createHash("sha256").update(Buffer.alloc(0)).digest("hex");
  const signed = authorization(config, "GET", url, emptyHash);
  const response = await fetch(url, { headers: { Authorization: signed.authorization, "x-amz-date": signed.amzDate, "x-amz-content-sha256": signed.payloadHash } });
  if (!response.ok) throw new Error(`No se pudo leer el archivo del almacenamiento (${response.status}).`);
  return Buffer.from(await response.arrayBuffer());
}

export async function deleteObject(key: string) {
  const config = getConfig();
  const url = objectUrl(config, key);
  const emptyHash = createHash("sha256").update(Buffer.alloc(0)).digest("hex");
  const signed = authorization(config, "DELETE", url, emptyHash);
  const response = await fetch(url, { method: "DELETE", headers: { Authorization: signed.authorization, "x-amz-date": signed.amzDate, "x-amz-content-sha256": signed.payloadHash } });
  if (!response.ok && response.status !== 404) throw new Error(`No se pudo limpiar el archivo temporal (${response.status}).`);
}
