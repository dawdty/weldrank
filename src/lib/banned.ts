/** Shared (client + server) helpers for the "banned" error raised by the DB and API routes. */

export const BANNED_MESSAGE =
  "Your account has been suspended by a moderator, so you can't post, vote or upload right now.";

/** True for a PostgREST error / API body whose message is the DB's 'banned' exception. */
export function isBannedError(error: { message?: string | null; error?: string | null } | null | undefined) {
  if (!error) return false;
  return error.message === "banned" || error.error === "banned";
}
