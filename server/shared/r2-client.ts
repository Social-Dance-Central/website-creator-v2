import { Agent as HttpsAgent } from "node:https";
import { S3Client } from "@aws-sdk/client-s3";
import { NodeHttpHandler } from "@smithy/node-http-handler";
const clients = new Map<string, S3Client>();
/** Reuse bounded S3 transports for media, export files, manifests and archives. */
export function getR2Client(endpoint: string | undefined, accessKeyId: string | undefined, secretAccessKey: string | undefined): S3Client {
  if (!endpoint || !accessKeyId || !secretAccessKey) throw new Error("R2 is not configured");
  const key = JSON.stringify([endpoint, accessKeyId, secretAccessKey]);
  let client = clients.get(key);
  if (!client) {
    // Keep-alive agent so warm TCP/TLS connections are REUSED across the many
    // small PutObject bursts a variant/export backfill fires, instead of being
    // re-dialed each time. Without this, sustained load exhausts the default
    // 50-socket pool and new sockets can't be established inside the connect
    // timeout → "@smithy/node-http-handler ... did not establish a connection".
    // `maxSockets` is raised in step with the callers' bounded fan-out.
    const requestHandler = new NodeHttpHandler({
      httpsAgent: new HttpsAgent({ keepAlive: true, maxSockets: 64 }),
      connectionTimeout: 10000,
      requestTimeout: 30000,
      throwOnRequestTimeout: true,
    });
    client = new S3Client({
      region: "auto", endpoint, forcePathStyle: true, credentials: { accessKeyId, secretAccessKey },
      maxAttempts: 3, requestHandler,
    });
    clients.set(key, client);
  }
  return client;
}
