import { describe, expect, it } from "vitest";
import {
  extractEmailAddress,
  isValidPostgresUrl,
  parseAuthEnv,
  parseDatabaseEnv,
  parseEmailEnv,
  parseServerEnv,
} from "@/lib/env";
import { ConfigurationError } from "@/lib/errors/app-error";

const VALID_DEV_ENV = {
  DATABASE_URL:
    "postgresql://user:pass@ep-test-pooler.ap-southeast-1.aws.neon.tech/organisasiku?sslmode=require",
  BETTER_AUTH_SECRET: "k9xP2mQ8vL4nR7tW1yB5cF0hJ6sD3zA9",
  BETTER_AUTH_URL: "http://localhost:3000",
  BETTER_AUTH_TRUSTED_ORIGINS: "https://staging.organisasiku.id, https://app.organisasiku.id",
  RESEND_API_KEY: "re_live_non_placeholder_key_987654",
  EMAIL_FROM: "OrganisasiKu <noreply@organisasiku.id>",
  NODE_ENV: "development",
};

describe("Environment validation boundary", () => {
  it("parses complete valid server environment including trusted origins", () => {
    const parsed = parseServerEnv(VALID_DEV_ENV);
    expect(parsed.DATABASE_URL).toBe(VALID_DEV_ENV.DATABASE_URL);
    expect(parsed.BETTER_AUTH_TRUSTED_ORIGINS).toEqual([
      "https://staging.organisasiku.id",
      "https://app.organisasiku.id",
    ]);
  });

  it("extracts email addresses from display-name headers and raw addresses", () => {
    expect(extractEmailAddress("OrganisasiKu <noreply@organisasiku.id>")).toBe(
      "noreply@organisasiku.id"
    );
    expect(extractEmailAddress("noreply@organisasiku.id")).toBe("noreply@organisasiku.id");
  });

  it("rejects malformed PostgreSQL URLs and production placeholder hosts (including .env.example HOST)", () => {
    expect(isValidPostgresUrl("postgresql://")).toBe(false);
    expect(isValidPostgresUrl("postgresql://localhost:5432")).toBe(false);
    expect(isValidPostgresUrl("postgresql://localhost:5432/")).toBe(false);
    expect(isValidPostgresUrl("mysql://localhost:3306/db")).toBe(false);

    expect(() => parseDatabaseEnv({ DATABASE_URL: "postgresql://" })).toThrow(
      ConfigurationError
    );

    // Regression test (Audit H-2): WHATWG URL lowercases HOST -> host
    expect(() =>
      parseDatabaseEnv({
        DATABASE_URL: "postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require",
        NODE_ENV: "production",
      })
    ).toThrow(ConfigurationError);

    expect(() =>
      parseDatabaseEnv({
        DATABASE_URL: "postgresql://user:pass@db.organisasiku.example/db?sslmode=require",
        NODE_ENV: "production",
      })
    ).toThrow(ConfigurationError);

    expect(() =>
      parseDatabaseEnv({
        DATABASE_URL: "postgresql://user:pass@db.organisasiku.invalid/db?sslmode=require",
        NODE_ENV: "production",
      })
    ).toThrow(ConfigurationError);

    expect(() =>
      parseDatabaseEnv({
        DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
        NODE_ENV: "production",
      })
    ).toThrow(ConfigurationError);

    expect(() =>
      parseDatabaseEnv({
        DATABASE_URL: "postgresql://user:pass@ep.neon.tech/db?sslmode=disable",
        NODE_ENV: "production",
      })
    ).toThrow(ConfigurationError);
  });

  it("rejects weak secrets, placeholder secrets, and non-HTTPS URLs/trusted origins in production", () => {
    expect(() =>
      parseAuthEnv({
        BETTER_AUTH_SECRET: "short",
        BETTER_AUTH_URL: "http://localhost:3000",
      })
    ).toThrow(ConfigurationError);

    expect(() =>
      parseAuthEnv({
        BETTER_AUTH_SECRET: "replace-with-a-cryptographically-random-32-plus-char-secret",
        BETTER_AUTH_URL: "https://organisasiku.id",
        NODE_ENV: "production",
      })
    ).toThrow(ConfigurationError);

    expect(() =>
      parseAuthEnv({
        BETTER_AUTH_SECRET: VALID_DEV_ENV.BETTER_AUTH_SECRET,
        BETTER_AUTH_URL: "http://insecure.organisasiku.id",
        NODE_ENV: "production",
      })
    ).toThrow(ConfigurationError);

    // Regression test (Audit M-3): production trusted origins must use https://
    expect(() =>
      parseAuthEnv({
        BETTER_AUTH_SECRET: VALID_DEV_ENV.BETTER_AUTH_SECRET,
        BETTER_AUTH_URL: "https://organisasiku.id",
        BETTER_AUTH_TRUSTED_ORIGINS: "https://app.organisasiku.id, http://staging.organisasiku.id",
        NODE_ENV: "production",
      })
    ).toThrow(ConfigurationError);

    expect(() =>
      parseAuthEnv({
        BETTER_AUTH_SECRET: VALID_DEV_ENV.BETTER_AUTH_SECRET,
        BETTER_AUTH_URL: "http://localhost:3000",
        BETTER_AUTH_TRUSTED_ORIGINS: "not-a-valid-url",
      })
    ).toThrow(ConfigurationError);
  });

  it("rejects malformed sender emails and placeholder domains/keys in production", () => {
    expect(() =>
      parseEmailEnv({
        RESEND_API_KEY: "re_valid_prefix_1234",
        EMAIL_FROM: "@@@",
      })
    ).toThrow(ConfigurationError);

    expect(() =>
      parseEmailEnv({
        RESEND_API_KEY: "re_replace_with_your_api_key",
        EMAIL_FROM: "OrganisasiKu <noreply@organisasiku.id>",
        NODE_ENV: "production",
      })
    ).toThrow(ConfigurationError);

    // Regression test (Audit M-3): reject .invalid and .example sender domains in prod
    expect(() =>
      parseEmailEnv({
        RESEND_API_KEY: "re_live_non_placeholder_key_987654",
        EMAIL_FROM: "OrganisasiKu <noreply@example.invalid>",
        NODE_ENV: "production",
      })
    ).toThrow(ConfigurationError);

    expect(() =>
      parseEmailEnv({
        RESEND_API_KEY: "re_live_non_placeholder_key_987654",
        EMAIL_FROM: "OrganisasiKu <noreply@organisasiku.example>",
        NODE_ENV: "production",
      })
    ).toThrow(ConfigurationError);
  });

  it("does not leak secret values inside ConfigurationError messages", () => {
    const secret = "super-sensitive-short-val";
    try {
      parseAuthEnv({
        BETTER_AUTH_SECRET: secret,
        BETTER_AUTH_URL: "http://localhost:3000",
      });
      expect.unreachable("Expected ConfigurationError");
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigurationError);
      expect((error as Error).message).not.toContain(secret);
    }
  });
});
