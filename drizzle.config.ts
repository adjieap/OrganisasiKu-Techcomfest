import { config as loadEnv } from "dotenv";
import { defineConfig } from "drizzle-kit";

// Match Next.js local environment precedence (.env.local overrides .env)
loadEnv({ path: ".env.local" });
loadEnv();

const cliArgs = process.argv.slice(2);
const requiresLiveDatabase = cliArgs.some((arg) =>
  ["migrate", "push", "pull", "studio", "introspect", "check"].includes(arg)
);

const directUrl = process.env.DATABASE_URL_UNPOOLED?.trim() ?? "";
const pooledUrl = process.env.DATABASE_URL?.trim() ?? "";
const databaseUrl = directUrl || pooledUrl;

if (requiresLiveDatabase && !databaseUrl) {
  throw new Error(
    "DATABASE_URL_UNPOOLED or DATABASE_URL is required for Drizzle database commands (migrate/studio). " +
      "Set DATABASE_URL_UNPOOLED (preferred direct Neon URL) or DATABASE_URL in .env.local before running this command."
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
