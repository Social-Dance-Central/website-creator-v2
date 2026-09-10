import { S3Client } from "@aws-sdk/client-s3";
const clients = new Map<string, S3Client>();
/** Reuse bounded S3 transports for media, export files, manifests and archives. */
export function getR2Client(endpoint: string | undefined, accessKeyId: string | undefined, secretAccessKey: string | undefined): S3Client {
  if (!endpoint || !accessKeyId || !secretAccessKey) throw new Error("R2 is not configured");
  const key = JSON.stringify([endpoint, accessKeyId, secretAccessKey]);
  let client = clients.get(key);
  if (!client) {
    client = new S3Client({
      region: "auto", endpoint, forcePathStyle: true, credentials: { accessKeyId, secretAccessKey },
      maxAttempts: 3, requestHandler: { connectionTimeout: 5000, requestTimeout: 30000, throwOnRequestTimeout: true },
    });
    clients.set(key, client);
  }
  return client;
}
