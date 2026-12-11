import { timingSafeEqual } from "node:crypto";

function isLocalRequest(request: Request) {
  if (process.env.NODE_ENV !== "development") return false;
  const host = request.headers.get("host");
  if (!host) return false;
  try {
    const hostname = new URL(`http://${host}`).hostname;
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "::1";
  } catch {
    return false;
  }
}

export function isAuthorizedPersonaAdmin(request: Request) {
  const configuredToken = process.env.PERSONA_ADMIN_TOKEN;
  if (!configuredToken) return isLocalRequest(request);
  const providedToken = request.headers.get("x-admin-token") || "";
  const expected = Buffer.from(configuredToken);
  const received = Buffer.from(providedToken);
  return expected.length === received.length && timingSafeEqual(expected, received);
}
