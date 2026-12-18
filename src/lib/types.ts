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
  score: number; // Elo, starts at 1000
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
