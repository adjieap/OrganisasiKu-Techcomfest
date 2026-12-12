import { describe, expect, it } from "vitest";
import {
  getEnvReadiness,
  parseAuthEnv,
  parseDatabaseEnv,
  parseEmailEnv,
  parseServerEnv,
} from "@/lib/env";
import { ConfigurationError } from "@/lib/errors/app-error";

const VALID_ENV = {
  DATABASE_URL: "postgresql://user:pass@ep-test.ap-southeast-1.aws.neon.tech/organisasiku?sslmode=require",
  BETTER_AUTH_SECRET: "a-very-secure-secret-key-with-at-least-32-characters",
  BETTER_AUTH_URL: "http://localhost:3000",
  RESEND_API_KEY: "re_test_placeholder_key_12345",
  EMAIL_FROM: "OrganisasiKu <noreply@example.invalid>",
  NODE_ENV: "test",
};

describe("Environment validation boundary", () => {
  it("parses complete valid server environment", () => {
    const parsed = parseServerEnv(VALID_ENV);
    expect(parsed.DATABASE_URL).toBe(VALID_ENV.DATABASE_URL);
    expect(parsed.BETTER_AUTH_URL).toBe("http://localhost:3000");
    expect(parsed.NODE_ENV).toBe("test");
  });

  it("rejects non-postgres DATABASE_URL with ConfigurationError", () => {
    expect(() => parseDatabaseEnv({ DATABASE_URL: "mysql://localhost:3306/db" })).toThrow(
      ConfigurationError
    );
    expect(() => parseDatabaseEnv({})).toThrow(ConfigurationError);
  });

  it("rejects weak BETTER_AUTH_SECRET or invalid BETTER_AUTH_URL", () => {
    expect(() =>
      parseAuthEnv({
        BETTER_AUTH_SECRET: "too-short",
        BETTER_AUTH_URL: "http://localhost:3000",
      })
    ).toThrow(ConfigurationError);

    expect(() =>
      parseAuthEnv({
        BETTER_AUTH_SECRET: VALID_ENV.BETTER_AUTH_SECRET,
        BETTER_AUTH_URL: "not-a-url",
      })
    ).toThrow(ConfigurationError);
  });

  it("rejects malformed Resend API keys and sender addresses", () => {
    expect(() =>
      parseEmailEnv({
        RESEND_API_KEY: "invalid_key",
        EMAIL_FROM: "OrganisasiKu <noreply@example.invalid>",
      })
    ).toThrow(ConfigurationError);

    expect(() =>
      parseEmailEnv({
        RESEND_API_KEY: "re_valid_prefix",
        EMAIL_FROM: "missing-at-symbol",
      })
    ).toThrow(ConfigurationError);
  });

  it("reports boolean readiness without exposing values", () => {
    expect(getEnvReadiness({})).toEqual({
      databaseConfigured: false,
      authConfigured: false,
      emailConfigured: false,
    });
    expect(getEnvReadiness(VALID_ENV)).toEqual({
      databaseConfigured: true,
      authConfigured: true,
      emailConfigured: true,
    });
  });
});
