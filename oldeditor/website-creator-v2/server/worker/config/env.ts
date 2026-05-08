import { workerEnvSchema } from "../../shared/env.js";
import type { WorkerEnv } from "../../shared/env.js";

function loadEnv(): WorkerEnv {
  const result = workerEnvSchema.safeParse(process.env);
  if (!result.success) {
    const formatted = result.error.flatten().fieldErrors as Record<string, string[]>;
    const message = Object.entries(formatted)
      .map(([key, errors]) => `  ${key}: ${errors.join(", ")}`)
      .join("\n");
    throw new Error(`Worker env validation failed:\n${message}`);
  }
  return result.data;
}

export const env = loadEnv();
