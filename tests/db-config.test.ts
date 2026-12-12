import fs from "node:fs";
import path from "node:path";
import { getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createDb } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { ConfigurationError } from "@/lib/errors/app-error";

describe("Database foundation (Neon + Drizzle)", () => {
  it("rejects invalid database URLs before creating Drizzle client", () => {
    expect(() => createDb("")).toThrow(ConfigurationError);
    expect(() => createDb("https://not-a-postgres-url.example")).toThrow(ConfigurationError);
  });

  it("initializes Drizzle client cleanly for valid PostgreSQL connection string", () => {
    const db = createDb("postgresql://user:pass@localhost:5432/organisasiku?sslmode=require");
    expect(typeof db.select).toBe("function");
    expect(typeof db.insert).toBe("function");
  });

  it("exports Better Auth core tables with expected SQL table names", () => {
    expect(getTableName(schema.user)).toBe("user");
    expect(getTableName(schema.session)).toBe("session");
    expect(getTableName(schema.account)).toBe("account");
    expect(getTableName(schema.verification)).toBe("verification");
  });

  it("generates SQL migration artifacts under drizzle/", () => {
    const drizzleDir = path.resolve(process.cwd(), "drizzle");
    expect(fs.existsSync(drizzleDir)).toBe(true);
    const sqlFiles = fs.readdirSync(drizzleDir).filter((file) => file.endsWith(".sql"));
    expect(sqlFiles.length).toBeGreaterThanOrEqual(1);
    const firstMigration = fs.readFileSync(path.join(drizzleDir, sqlFiles[0]!), "utf8");
    expect(firstMigration).toContain('CREATE TABLE "user"');
    expect(firstMigration).toContain('CREATE TABLE "session"');
    expect(firstMigration).toContain('CREATE TABLE "account"');
    expect(firstMigration).toContain('CREATE TABLE "verification"');
  });
});
