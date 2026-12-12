import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * Isolated child-process runner for verifying Better Auth Origin/CSRF enforcement
 * under a genuine non-test Node.js runtime (`NODE_ENV=development`).
 *
 * Why a child process?
 * `@better-auth/core/env` captures `NODE_ENV` once at ESM module-import time
 * (`const nodeENV = env.NODE_ENV ?? ""`). Because Vitest boots with `NODE_ENV=test`,
 * stubbing `NODE_ENV` inside a Vitest worker cannot alter Better Auth's cached `isTest()`.
 * Spawning a fresh Node process with `NODE_ENV=development` (and without `TEST`) before
 * importing `src/lib/auth/config.ts` exercises the real production `createAuth()` factory
 * with zero modifications to production configuration and zero database connections.
 */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..", "..");
const srcDir = path.resolve(repoRoot, "src");

function failEarly(message) {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}

// 1. Fail closed before importing Better Auth if the process is not genuinely non-test.
if (process.env.NODE_ENV !== "development") {
  failEarly(
    `origin-check-child requires NODE_ENV=development at process startup (got "${process.env.NODE_ENV ?? ""}").`
  );
}
if (process.env.TEST && process.env.TEST !== "false") {
  failEarly("origin-check-child must not run with TEST env enabled.");
}

// 2. Register a narrow synchronous ESM resolver for `@/*` and extensionless TS imports inside `src/`.
function resolveTsPath(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.mts`,
    path.join(basePath, "index.ts"),
    path.join(basePath, "index.mts"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return pathToFileURL(candidate).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      const target = path.resolve(srcDir, specifier.slice(2));
      const resolvedUrl = resolveTsPath(target);
      if (resolvedUrl) {
        return { url: resolvedUrl, shortCircuit: true };
      }
    }

    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file:")
    ) {
      const parentPath = fileURLToPath(context.parentURL);
      if (parentPath.startsWith(srcDir)) {
        const target = path.resolve(path.dirname(parentPath), specifier);
        const resolvedUrl = resolveTsPath(target);
        if (resolvedUrl) {
          return { url: resolvedUrl, shortCircuit: true };
        }
      }
    }

    return nextResolve(specifier, context);
  },
});

async function readStdinJson(maxBytes = 16_384) {
  const chunks = [];
  let total = 0;
  for await (const chunk of process.stdin) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error("origin-check-child stdin payload exceeded 16KB limit.");
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    throw new Error("origin-check-child received empty stdin payload.");
  }
  return JSON.parse(raw);
}

async function main() {
  const payload = await readStdinJson();

  const baseURL = typeof payload.baseURL === "string" ? payload.baseURL : "";
  const trustedOrigins = Array.isArray(payload.trustedOrigins)
    ? payload.trustedOrigins.filter((item) => typeof item === "string")
    : [];
  const endpointPath =
    typeof payload.endpointPath === "string" ? payload.endpointPath : "";
  const requestOrigin =
    typeof payload.requestOrigin === "string" ? payload.requestOrigin : "";
  const cookieHeader =
    typeof payload.cookieHeader === "string" ? payload.cookieHeader : "";

  const parsedBase = new URL(baseURL);
  if (parsedBase.protocol !== "http:" && parsedBase.protocol !== "https:") {
    throw new Error("baseURL must use http or https.");
  }
  if (!endpointPath.startsWith("/api/auth/")) {
    throw new Error("endpointPath must start with /api/auth/.");
  }
  if (!requestOrigin) {
    throw new Error("requestOrigin is required.");
  }
  if (!cookieHeader) {
    throw new Error("cookieHeader is required.");
  }

  // 3. Dynamically import the REAL production createAuth() factory AFTER NODE_ENV check & hooks.
  const authConfigUrl = pathToFileURL(
    path.resolve(srcDir, "lib/auth/config.ts")
  ).href;
  const [{ createAuth }, { toNextJsHandler }, { isTest }] = await Promise.all([
    import(authConfigUrl),
    import("better-auth/next-js"),
    import("@better-auth/core/env"),
  ]);

  // 4. Fail-closed inert DB proxy: guarantees zero Neon pool creation and detects any DB touch.
  let dbTouched = false;
  const failDbAccess = (op) => {
    dbTouched = true;
    throw new Error(
      `Unexpected database access (${String(op)}) during isolated origin check.`
    );
  };
  const inertDb = new Proxy(
    { _: {} },
    {
      get(target, prop) {
        if (prop in target) {
          return target[prop];
        }
        if (typeof prop === "symbol" || prop === "then") {
          return undefined;
        }
        return () => failDbAccess(prop);
      },
    }
  );

  // Generate an ephemeral synthetic secret inside the child process (never pass real secrets).
  const ephemeralSecret = randomBytes(32).toString("hex");

  const auth = createAuth({
    db: inertDb,
    env: {
      NODE_ENV: "development",
      BETTER_AUTH_URL: baseURL,
      BETTER_AUTH_SECRET: ephemeralSecret,
      BETTER_AUTH_TRUSTED_ORIGINS: trustedOrigins,
    },
  });

  const handler = toNextJsHandler(auth);
  const request = new Request(`${parsedBase.origin}${endpointPath}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: requestOrigin,
      Cookie: cookieHeader,
    },
    body: JSON.stringify({}),
  });

  const response = await handler.POST(request);
  let errorCode = null;
  try {
    const body = await response.json();
    if (body && typeof body.code === "string") {
      errorCode = body.code.replace(/[^A-Z0-9_]/gi, "").slice(0, 64);
    }
  } catch {
    errorCode = null;
  }

  const result = {
    nodeEnv: process.env.NODE_ENV,
    betterAuthIsTest: Boolean(isTest()),
    status: response.status,
    errorCode,
    dbTouched,
  };

  process.stdout.write(`${JSON.stringify(result)}\n`);
  process.exit(0);
}

main().catch((err) => {
  const message =
    err instanceof Error ? err.message : "Unknown child process error.";
  // Never emit cookies, connection strings, or secrets.
  const sanitized = message
    .replace(/postgresql:\/\/\S+/gi, "[redacted-url]")
    .replace(/organisasiku\.session_token=[^;\s]+/gi, "[redacted-cookie]");
  process.stderr.write(`${sanitized}\n`);
  process.exit(1);
});
