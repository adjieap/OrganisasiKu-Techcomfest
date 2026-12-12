import { config as loadEnv } from "dotenv";
import { defineConfig } from "drizzle-kit";

// Match Next.js local environment precedence (.env.local overrides .env)
loadEnv({ path: ".env.local" });
loadEnv();

const cliArgs = process.argv.slice(2);
const requiresLiveDatabase = cliArgs.some((arg) =>
  ["migrate", "push", "pull", "studio", "introspect", "check"].includes(arg)
);

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";

if (requiresLiveDatabase && !databaseUrl) {
  throw new Error(
    "DATABASE_URL is required for Drizzle database commands (migrate/studio). " +
      "Set DATABASE_URL in .env.local or your runtime environment before running this command."
  );
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: databaseUrl,
  },
  strict: true,
  verbose: true,
});
