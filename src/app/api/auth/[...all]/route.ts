import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth/config";
import { toErrorResponse } from "@/lib/errors/app-error";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { GET: authGet } = toNextJsHandler(getAuth());
    return await authGet(request);
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const { POST: authPost } = toNextJsHandler(getAuth());
    return await authPost(request);
  } catch (error) {
    return toErrorResponse(error);
  }
}
