import { createAuthClient } from "better-auth/react";

const baseURL =
  typeof window !== "undefined"
    ? window.location.origin
    : (import.meta.env.VITE_APP_ORIGIN ?? "http://localhost:3000");

export const authClient = createAuthClient({ baseURL });

export async function signInWithCloudflare() {
  await authClient.signIn.social({
    provider: "cloudflare",
    callbackURL: "/setup/cloudflare",
  });
}

export async function signOut() {
  await authClient.signOut();
}
