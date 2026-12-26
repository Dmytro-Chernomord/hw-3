import type { FirstAdminSettings } from "./employees/first-admin.ts";

export type Config = {
  port: number;
  databasePath: string;
  production: boolean;
  /** Checked only when the first admin has to be created. */
  firstAdmin: FirstAdminSettings;
};

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  return {
    port: parsePort(env.PORT || "3000"),
    databasePath: env.DATABASE_PATH || "./data/inventory.db",
    production: env.NODE_ENV === "production",
    firstAdmin: {
      username: env.ADMIN_USERNAME,
      password: env.ADMIN_PASSWORD,
    },
  };
}

function parsePort(value: string): number {
  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    throw new Error(`PORT must be an integer from 1 to 65535, got "${value}"`);
  }
  return port;
}
