import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth/config";
import { toErrorResponse } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { GET: authGet } = toNextJsHandler(getAuth());
    return await authGet(request);
  } catch (error) {
    logServerError("api.auth.error", error, {
      route: "/api/auth/[...all]",
      method: "GET",
    });
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const { POST: authPost } = toNextJsHandler(getAuth());
    return await authPost(request);
  } catch (error) {
    logServerError("api.auth.error", error, {
      route: "/api/auth/[...all]",
      method: "POST",
    });
    return toErrorResponse(error);
  }
}
