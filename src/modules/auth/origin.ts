import "server-only";
import { headers } from "next/headers";
import { publicAppOrigin } from "./confirmation";

export async function appOrigin() {
  const requestHeaders = await headers();
  const devHost = requestHeaders.get("host");
  return publicAppOrigin({
    appUrl: process.env.APP_URL, renderUrl: process.env.RENDER_EXTERNAL_URL,
    requestOrigin: requestHeaders.get("origin") ?? (devHost ? `http://${devHost}` : undefined),
    production: process.env.NODE_ENV === "production",
  });
}
