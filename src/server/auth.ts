import { betterAuth } from "better-auth";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { getRequest } from "@tanstack/react-start/server";

// These must also be allowed on the Cloudflare OAuth client. We request them
// explicitly instead of relying on Better Auth's implicit `user-details.read`
// default so the client allowlist and the code stay in sync.
export const CLOUDFLARE_OAUTH_SCOPES = [
  "user-details.read",
  "account-settings.read",
  "d1.read",
  "d1.write",
  "workers-r2.read",
  "workers-r2.write",
  "offline_access",
] as const;

export interface AuthEnv {
  APP_ORIGIN: string;
  BETTER_AUTH_SECRET: string;
  CLOUDFLARE_OAUTH_CLIENT_ID: string;
  CLOUDFLARE_OAUTH_CLIENT_SECRET: string;
  DEMO_MODE: boolean;
}

export interface SessionUser {
  user: {
    id: string;
    name?: string | null;
    email?: string | null;
  };
  demo: boolean;
}

export function getAuthEnv(): AuthEnv {
  return {
    APP_ORIGIN: process.env.APP_ORIGIN ?? "http://localhost:3000",
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "",
    CLOUDFLARE_OAUTH_CLIENT_ID:
      process.env.CLOUDFLARE_OAUTH_CLIENT_ID ?? "aaa42658e1b8e4a7cc1a506455e4391c",
    CLOUDFLARE_OAUTH_CLIENT_SECRET: process.env.CLOUDFLARE_OAUTH_CLIENT_SECRET ?? "",
    DEMO_MODE: process.env.DEMO_MODE === "1",
  };
}

export function isAuthConfigured() {
  const env = getAuthEnv();
  return Boolean(env.BETTER_AUTH_SECRET && env.CLOUDFLARE_OAUTH_CLIENT_SECRET);
}

export function createAuth() {
  const env = getAuthEnv();

  return betterAuth({
    baseURL: env.APP_ORIGIN,
    secret: env.BETTER_AUTH_SECRET || "dev-only-insecure-secret-change-me",
    socialProviders: {
      cloudflare: {
        clientId: env.CLOUDFLARE_OAUTH_CLIENT_ID,
        clientSecret: env.CLOUDFLARE_OAUTH_CLIENT_SECRET,
        scope: [...CLOUDFLARE_OAUTH_SCOPES],
        disableDefaultScope: true,
      },
    },
    session: {
      // Agent tokens replay the stateless browser session, so both the
      // session and its cookie cache must outlive the longest token TTL.
      expiresIn: 30 * 24 * 60 * 60,
      cookieCache: {
        enabled: true,
        maxAge: 30 * 24 * 60 * 60,
        strategy: "jwe",
        refreshCache: true,
      },
    },
    account: {
      storeStateStrategy: "cookie",
      storeAccountCookie: true,
      accountLinking: { enabled: false },
    },
    plugins: [tanstackStartCookies()],
    trustedOrigins: [env.APP_ORIGIN],
  });
}

export async function getSessionUser(headers?: Headers): Promise<SessionUser | null> {
  if (getAuthEnv().DEMO_MODE) {
    return {
      user: { id: "demo_user", name: "Liting", email: "liting@looma.local" },
      demo: true,
    };
  }

  if (!isAuthConfigured()) return null;

  const requestHeaders = headers ?? getRequest().headers;
  const auth = createAuth();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session?.user) return null;

  return {
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
    },
    demo: false,
  };
}
