"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { captureLocation } from "@/app/auth/location";
import {
  fieldErrors,
  safeNext,
  signInSchema,
  signUpSchema,
  type FieldErrors,
} from "@/components/auth/validation";

export type AuthFormState = {
  status: "idle" | "error" | "confirm" | "resent";
  message?: string;
  fieldErrors?: FieldErrors;
  /** Echoed back so the form keeps its values after a failed submit. */
  values?: { username?: string; email?: string };
  /** Set when the email needs confirming (offers a resend button). */
  unconfirmedEmail?: string;
};

async function siteOrigin(h: Headers) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  const origin = h.get("origin");
  if (origin) return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

function callbackUrl(origin: string, next: string) {
  return `${origin}/auth/callback?next=${encodeURIComponent(next)}`;
}

/**
 * Store location + claim this device's anonymous votes before redirecting, so the
 * next page (e.g. /upload's vote gate) already sees the claimed votes. Vercel geo
 * headers make this fast; the fallback lookup has a 1.5 s timeout. Never throws.
 */
async function captureLocationNow(userId: string) {
  const result = await captureLocation(userId, new Headers(await headers()));
  if (result.status === "error") console.error("[location]", result.message);
}

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrors(parsed.error), values: { email } };
  }
  const { password } = parsed.data;
  const next = safeNext(parsed.data.next);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: parsed.data.email, password });

  if (error || !data.user) {
    if (error?.code === "email_not_confirmed") {
      return {
        status: "error",
        message: "Confirm your email first — check your inbox for the link we sent.",
        values: { email },
        unconfirmedEmail: parsed.data.email,
      };
    }
    if (error?.code === "invalid_credentials" || error?.status === 400) {
      return { status: "error", message: "Incorrect email or password.", values: { email } };
    }
    if (error?.status === 429) {
      return { status: "error", message: "Too many attempts. Wait a minute and try again.", values: { email } };
    }
    return { status: "error", message: "Couldn't sign you in. Please try again.", values: { email } };
  }

  await captureLocationNow(data.user.id);
  redirect(next);
}

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const raw = Object.fromEntries(formData);
  const values = { username: String(raw.username ?? ""), email: String(raw.email ?? "") };
  const parsed = signUpSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrors(parsed.error), values };
  }
  const { username, email, password } = parsed.data;
  const next = safeNext(parsed.data.next);
  const supabase = await createClient();

  // Friendly pre-check (the DB unique constraint is the real guard).
  const { data: existing } = await supabase
    .from("public_profiles")
    .select("id")
    .eq("username", username)
    .maybeSingle();
  if (existing) {
    return { status: "error", fieldErrors: { username: "That username is taken — try another." }, values };
  }

  const origin = await siteOrigin(await headers());
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { username }, emailRedirectTo: callbackUrl(origin, next) },
  });

  if (error) {
    if (error.code === "user_already_exists" || error.code === "email_exists") {
      return { status: "error", fieldErrors: { email: "An account with this email already exists." }, values };
    }
    if (error.code === "weak_password") {
      return { status: "error", fieldErrors: { password: error.message }, values };
    }
    if (error.status === 429 || error.code === "over_email_send_rate_limit") {
      return { status: "error", message: "Too many sign-up attempts. Wait a few minutes and try again.", values };
    }
    // The profile trigger failing (unique / check constraint on username) surfaces
    // from GoTrue as a generic "Database error saving new user".
    if (/database error/i.test(error.message) || error.code === "unexpected_failure") {
      return { status: "error", fieldErrors: { username: "That username is taken — try another." }, values };
    }
    return { status: "error", message: error.message || "Couldn't create your account.", values };
  }

  // With email confirmation on, an existing email returns an obfuscated user with no identities.
  if (data.user && data.user.identities?.length === 0) {
    return { status: "error", fieldErrors: { email: "An account with this email already exists." }, values };
  }

  if (data.session && data.user) {
    await captureLocationNow(data.user.id);
    redirect(next);
  }

  return { status: "confirm", values, unconfirmedEmail: email };
}

export async function resendConfirmation(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const parsed = signInSchema.pick({ email: true, next: true }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Enter a valid email address." };
  const supabase = await createClient();
  const origin = await siteOrigin(await headers());
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    options: { emailRedirectTo: callbackUrl(origin, safeNext(parsed.data.next)) },
  });
  if (error) {
    return {
      status: "error",
      message: error.status === 429 ? "Please wait a minute before requesting another email." : error.message,
      unconfirmedEmail: parsed.data.email,
    };
  }
  return { status: "resent", unconfirmedEmail: parsed.data.email };
}
