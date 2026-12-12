import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/errors/app-error";
import { logServerError } from "@/lib/logging/logger";
import { getPublicHealth } from "@/server/services/health.service";

export const dynamic = "force-dynamic";

export function GET() {
  try {
    return NextResponse.json(getPublicHealth(), { status: 200 });
  } catch (error) {
    logServerError("api.health.error", error, {
      route: "/api/health",
      method: "GET",
    });
    return toErrorResponse(error);
  }
}
