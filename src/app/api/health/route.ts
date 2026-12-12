import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/errors/app-error";
import { getFoundationHealth } from "@/server/services/health.service";

export const dynamic = "force-dynamic";

export function GET() {
  try {
    const health = getFoundationHealth();
    return NextResponse.json(health, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
