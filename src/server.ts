import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { openDatabase } from "./db/database.ts";

function start(): void {
  const config = loadConfig(process.env);
  const db = openDatabase(config.databasePath);

  const server = createApp(db).listen(config.port, (error) => {
    if (error) fail(error);
    console.log(`Server is listening on http://localhost:${config.port}`);
  });

  const stop = () => {
    server.close(() => {
      db.$client.close();
      process.exit(0);
    });
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

function fail(error: unknown): never {
  console.error("Server failed to start:", error);
  process.exit(1);
}

try {
  start();
} catch (error) {
  fail(error);
}
