// Isomorphic auth validation shared by the forms (client) and actions (server).
import { z } from "zod";

export const USERNAME_RE = /^[a-z0-9_]{3,24}$/;

export const PASSWORD_RULES = [
  { id: "length", label: "At least 8 characters", test: (p: string) => p.length >= 8 },
  { id: "letter", label: "Contains a letter", test: (p: string) => /[A-Za-z]/.test(p) },
  { id: "number", label: "Contains a number", test: (p: string) => /\d/.test(p) },
] as const;

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Username must be at least 3 characters")
  .max(24, "Username must be at most 24 characters")
  .regex(USERNAME_RE, "Use only lowercase letters, numbers and underscores");

const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address"));

const passwordSchema = z
  .string()
  .max(72, "Password must be at most 72 characters")
  .superRefine((p, ctx) => {
    for (const rule of PASSWORD_RULES) {
      if (!rule.test(p)) ctx.addIssue({ code: "custom", message: `Password: ${rule.label.toLowerCase()}` });
    }
  });

export const signUpSchema = z
  .object({
    username: usernameSchema,
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    next: z.string().optional(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords don't match",
  });

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password"),
  next: z.string().optional(),
});

export type FieldErrors = Partial<Record<"username" | "email" | "password" | "confirmPassword", string>>;

export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path[0] as keyof FieldErrors;
    if (key && !out[key]) out[key] = issue.message;
  }
  return out;
}

/** Only allow same-origin relative paths ("/foo"), never "//evil.com" or "/\\evil.com". */
export function safeNext(next: unknown, fallback = "/"): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return fallback;
  }
  if (/[\u0000-\u001f]/.test(next)) return fallback;
  // Don't bounce back into the auth pages.
  if (/^\/(login|signup)(\/|\?|$)/.test(next)) return fallback;
  return next;
}
