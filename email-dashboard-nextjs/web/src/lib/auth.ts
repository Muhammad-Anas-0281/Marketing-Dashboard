import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, verifySessionToken } from "./session";

function same(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function checkCredentials(username: string, password: string): boolean {
  const u = process.env.DASHBOARD_USERNAME ?? "admin";
  const p = process.env.DASHBOARD_PASSWORD ?? "tww123";
  // evaluate both comparisons so timing does not reveal which one failed
  const okUser = same(username, u);
  const okPass = same(password, p);
  return okUser && okPass;
}

export async function currentUser(): Promise<string | null> {
  const jar = await cookies();
  return verifySessionToken(jar.get(SESSION_COOKIE)?.value);
}

/** For pages: redirect to the login page when there is no valid session. */
export async function requireUser(): Promise<string> {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}
