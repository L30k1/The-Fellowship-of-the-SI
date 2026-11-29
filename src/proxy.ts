import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

// Authorization runs next to data operations, through requireUser and RLS.
export default clerkMiddleware(() => {
  const response = NextResponse.next();
  response.headers.set("Cache-Control", "private, no-store");
  return response;
});
export const config = {
  matcher: ["/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)", "/(api|trpc)(.*)", "/__clerk/(.*)"],
};
