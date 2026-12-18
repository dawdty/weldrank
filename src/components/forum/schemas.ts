import { z } from "zod";
import { POST_BODY_MAX, THREAD_TITLE_MAX, THREAD_TITLE_MIN } from "./format";

// NUL is rejected by the database too; strip it from the count so the UI agrees.
const noNul = (s: string) => !s.includes("\u0000");

export const postBodySchema = z
  .string()
  .trim()
  .min(1, "Write something first.")
  .max(POST_BODY_MAX, `Keep it under ${POST_BODY_MAX.toLocaleString("en-US")} characters.`)
  .refine(noNul, "That text contains an invalid character.");

export const newThreadSchema = z.object({
  category: z.string().min(1, "Pick a category."),
  title: z
    .string()
    .trim()
    .min(THREAD_TITLE_MIN, `Titles need at least ${THREAD_TITLE_MIN} characters.`)
    .max(THREAD_TITLE_MAX, `Keep the title under ${THREAD_TITLE_MAX} characters.`)
    .refine(noNul, "That title contains an invalid character."),
  body: postBodySchema,
});

export type NewThreadInput = z.infer<typeof newThreadSchema>;
