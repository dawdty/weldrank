// Shared domain types. Mirrors the SQL contract in CONTRACT.md / supabase/migrations.
// Owned by the integrator — do not change shapes without updating CONTRACT.md.

export type Profile = {
  id: string;
  username: string;
  created_at: string;
  vote_count: number;
  location_city: string | null;
  location_region: string | null;
  location_country: string | null;
  location_updated_at: string | null;
  avatar_path: string | null; // path in the `avatars` bucket
  is_banned: boolean; // active ban (details are admin-only)
  user_score: number; // cumulative score: sum of weekly scores from finished weeks (may be negative)
  weekly_score: number; // this week's score: sum of this user's current weld scores (may be negative)
};

/** Row of the public `weld_feed` view (welds joined with author + top comment). */
export type WeldWithMeta = {
  id: string;
  user_id: string;
  username: string;
  title: string;
  image_path: string; // storage path inside the `welds` bucket
  width: number | null;
  height: number | null;
  score: number; // Elo (K=32), starts at 0, may be negative
  wins: number;
  losses: number;
  tags: string[];
  weld_confidence: number | null;
  created_at: string;
  comment_count: number;
  top_comment_body: string | null;
  top_comment_score: number | null;
  top_comment_username: string | null;
  /** Photo credit for openly licensed sourced photos; null for user photos. */
  source_credit: string | null;
  source_url: string | null;
  source_license: string | null;
  author_avatar_path: string | null;
  /** Author's cumulative score (sum of their finished weeks). */
  author_score: number;
  /** Top comment author's cumulative score; null when there is no top comment. */
  top_comment_author_score: number | null;
};

/** Row of the public `comment_feed` view. */
export type CommentWithMeta = {
  id: string;
  weld_id: string;
  user_id: string;
  username: string;
  body: string;
  score: number;
  created_at: string;
  weld_title: string;
  author_avatar_path: string | null;
  author_score: number; // author's cumulative score
};

export type CommentVoteValue = -1 | 0 | 1;

export type CastVoteResult = {
  winner_score: number;
  loser_score: number;
  vote_count: number; // voter's total votes after this one
};

/** SigLIP service response (POST {SIGLIP_SERVICE_URL}/classify). */
export type SiglipResult = {
  is_weld: boolean;
  weld_confidence: number;
  tags: { label: string; score: number }[];
  model: string;
};

export const VOTES_REQUIRED_TO_UPLOAD = 10;
export const MAX_UPLOAD_BYTES = 1_000_000;
export const WELD_BUCKET = "welds";
/** Minimum SigLIP `weld_confidence` to accept an upload (mirrors SIGLIP_WELD_THRESHOLD; enforced in POST /api/welds too). */
export const WELD_MIN_CONFIDENCE = 0.9;

// ---------------------------------------------------------------------------
// Avatars (profile pictures)
export const AVATAR_SIZE = 250; // px, square
export const AVATAR_BUCKET = "avatars";
export const MAX_AVATAR_UPLOAD_BYTES = 2_000_000; // raw upload cap; stored file is ~10-40 KB webp

/** Moderation service response (POST {MODERATION_SERVICE_URL}/moderate). */
export type ModerationResult = {
  allowed: boolean;
  explicit_score: number; // 0..1, higher = more likely explicit
  flags: { label: string; score: number }[]; // flagged concepts above their threshold
  model: string;
};

// ---------------------------------------------------------------------------
// Forum ("Discuss")
export type ForumCategory = {
  slug: string;
  name: string;
  description: string;
  sort_order: number; // ascending = estimated most-used first
  thread_count: number;
  last_post_at: string | null;
};

/** Row of the public `forum_thread_feed` view. */
export type ForumThread = {
  id: string;
  category_slug: string;
  category_name: string;
  user_id: string;
  username: string;
  author_avatar_path: string | null;
  title: string;
  body: string; // opening post, plain text
  created_at: string;
  last_post_at: string;
  reply_count: number;
  recent_post_count: number; // posts (incl. opening post) in the last 48 h
  last_poster_username: string | null;
  author_score: number; // thread author's cumulative score
  last_poster_score: number; // Weldrank score of last_poster_username (thread author if no replies)
};

/** Row of the public `forum_post_feed` view (replies only; opening post lives on the thread). */
export type ForumPost = {
  id: string;
  thread_id: string;
  user_id: string;
  username: string;
  author_avatar_path: string | null;
  body: string;
  created_at: string;
  author_score: number; // author's cumulative score
};
