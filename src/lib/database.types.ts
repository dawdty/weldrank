// Hand-written in the `supabase gen types typescript` format, matching
// supabase/migrations/*_init.sql. Replace with generated output once a project is linked:
//   supabase gen types typescript --linked --schema public > src/lib/database.types.ts
// Note: anon/authenticated can't select profiles.location_ip_hash/lat/lon (column grants);
// read profiles through the `public_profiles` view instead.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "13.0.5";
  };
  public: {
    Tables: {
      comment_votes: {
        Row: {
          comment_id: string;
          created_at: string;
          user_id: string;
          value: number;
        };
        Insert: {
          comment_id: string;
          created_at?: string;
          user_id: string;
          value: number;
        };
        Update: {
          comment_id?: string;
          created_at?: string;
          user_id?: string;
          value?: number;
        };
        Relationships: [
          {
            foreignKeyName: "comment_votes_comment_id_fkey";
            columns: ["comment_id"];
            isOneToOne: false;
            referencedRelation: "comment_feed";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comment_votes_comment_id_fkey";
            columns: ["comment_id"];
            isOneToOne: false;
            referencedRelation: "comments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comment_votes_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comment_votes_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      comments: {
        Row: {
          body: string;
          created_at: string;
          id: string;
          score: number;
          user_id: string;
          weld_id: string;
        };
        Insert: {
          body: string;
          created_at?: string;
          id?: string;
          score?: number;
          user_id?: string;
          weld_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          id?: string;
          score?: number;
          user_id?: string;
          weld_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "comments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_weld_id_fkey";
            columns: ["weld_id"];
            isOneToOne: false;
            referencedRelation: "weld_feed";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_weld_id_fkey";
            columns: ["weld_id"];
            isOneToOne: false;
            referencedRelation: "welds";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          id: string;
          location_city: string | null;
          location_country: string | null;
          location_ip_hash: string | null;
          location_lat: number | null;
          location_lon: number | null;
          location_region: string | null;
          location_updated_at: string | null;
          username: string;
          vote_count: number;
        };
        Insert: {
          created_at?: string;
          id: string;
          location_city?: string | null;
          location_country?: string | null;
          location_ip_hash?: string | null;
          location_lat?: number | null;
          location_lon?: number | null;
          location_region?: string | null;
          location_updated_at?: string | null;
          username: string;
          vote_count?: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          location_city?: string | null;
          location_country?: string | null;
          location_ip_hash?: string | null;
          location_lat?: number | null;
          location_lon?: number | null;
          location_region?: string | null;
          location_updated_at?: string | null;
          username?: string;
          vote_count?: number;
        };
        Relationships: [];
      };
      vote_throttle: {
        Row: {
          key: string;
          last_at: string;
        };
        Insert: {
          key: string;
          last_at: string;
        };
        Update: {
          key?: string;
          last_at?: string;
        };
        Relationships: [];
      };
      votes: {
        Row: {
          created_at: string;
          id: number;
          ip_hash: string;
          loser_id: string;
          voter_id: string | null;
          winner_id: string;
        };
        Insert: {
          created_at?: string;
          id?: never;
          ip_hash: string;
          loser_id: string;
          voter_id?: string | null;
          winner_id: string;
        };
        Update: {
          created_at?: string;
          id?: never;
          ip_hash?: string;
          loser_id?: string;
          voter_id?: string | null;
          winner_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "votes_loser_id_fkey";
            columns: ["loser_id"];
            isOneToOne: false;
            referencedRelation: "weld_feed";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "votes_loser_id_fkey";
            columns: ["loser_id"];
            isOneToOne: false;
            referencedRelation: "welds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "votes_voter_id_fkey";
            columns: ["voter_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "votes_voter_id_fkey";
            columns: ["voter_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "votes_winner_id_fkey";
            columns: ["winner_id"];
            isOneToOne: false;
            referencedRelation: "weld_feed";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "votes_winner_id_fkey";
            columns: ["winner_id"];
            isOneToOne: false;
            referencedRelation: "welds";
            referencedColumns: ["id"];
          },
        ];
      };
      welds: {
        Row: {
          bytes: number | null;
          created_at: string;
          height: number | null;
          id: string;
          image_path: string;
          losses: number;
          score: number;
          tags: string[];
          title: string;
          user_id: string;
          weld_confidence: number | null;
          source_credit: string | null;
          source_url: string | null;
          source_license: string | null;
          width: number | null;
          wins: number;
        };
        Insert: {
          bytes?: number | null;
          created_at?: string;
          height?: number | null;
          id?: string;
          image_path: string;
          losses?: number;
          score?: number;
          tags?: string[];
          title: string;
          user_id: string;
          weld_confidence?: number | null;
          source_credit?: string | null;
          source_url?: string | null;
          source_license?: string | null;
          width?: number | null;
          wins?: number;
        };
        Update: {
          bytes?: number | null;
          created_at?: string;
          height?: number | null;
          id?: string;
          image_path?: string;
          losses?: number;
          score?: number;
          tags?: string[];
          title?: string;
          user_id?: string;
          weld_confidence?: number | null;
          source_credit?: string | null;
          source_url?: string | null;
          source_license?: string | null;
          width?: number | null;
          wins?: number;
        };
        Relationships: [
          {
            foreignKeyName: "welds_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "welds_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      comment_feed: {
        Row: {
          body: string | null;
          created_at: string | null;
          id: string | null;
          score: number | null;
          user_id: string | null;
          username: string | null;
          weld_id: string | null;
          weld_title: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "comments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_weld_id_fkey";
            columns: ["weld_id"];
            isOneToOne: false;
            referencedRelation: "weld_feed";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comments_weld_id_fkey";
            columns: ["weld_id"];
            isOneToOne: false;
            referencedRelation: "welds";
            referencedColumns: ["id"];
          },
        ];
      };
      public_profiles: {
        Row: {
          created_at: string | null;
          id: string | null;
          location_city: string | null;
          location_country: string | null;
          location_region: string | null;
          location_updated_at: string | null;
          username: string | null;
          vote_count: number | null;
        };
        Relationships: [];
      };
      weld_feed: {
        Row: {
          comment_count: number | null;
          created_at: string | null;
          height: number | null;
          id: string | null;
          image_path: string | null;
          losses: number | null;
          score: number | null;
          tags: string[] | null;
          title: string | null;
          top_comment_body: string | null;
          top_comment_score: number | null;
          top_comment_username: string | null;
          user_id: string | null;
          username: string | null;
          weld_confidence: number | null;
          source_credit: string | null;
          source_url: string | null;
          source_license: string | null;
          width: number | null;
          wins: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "welds_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "welds_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      claim_anonymous_votes: {
        Args: { p_ip_hash: string; p_user: string };
        Returns: number;
      };
      cast_vote: {
        Args: {
          p_ip_hash: string;
          p_loser: string;
          p_voter?: string;
          p_winner: string;
        };
        Returns: {
          loser_score: number;
          vote_count: number;
          winner_score: number;
        }[];
      };
      get_vote_progress: {
        Args: { p_ip_hash: string; p_voter?: string };
        Returns: number;
      };
      get_matchup: {
        Args: { p_exclude?: string[] };
        Returns: {
          comment_count: number | null;
          created_at: string | null;
          height: number | null;
          id: string | null;
          image_path: string | null;
          losses: number | null;
          score: number | null;
          tags: string[] | null;
          title: string | null;
          top_comment_body: string | null;
          top_comment_score: number | null;
          top_comment_username: string | null;
          user_id: string | null;
          username: string | null;
          weld_confidence: number | null;
          width: number | null;
          wins: number | null;
        }[];
        SetofOptions: {
          from: "*";
          to: "weld_feed";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      set_profile_location: {
        Args: {
          p_city: string;
          p_country: string;
          p_ip_hash: string;
          p_lat: number;
          p_lon: number;
          p_region: string;
          p_user: string;
        };
        Returns: undefined;
      };
      vote_comment: {
        Args: { p_comment: string; p_value: number };
        Returns: number;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
