export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      blog_posts: {
        Row: {
          author: string | null
          content: string | null
          created_at: string
          excerpt: string | null
          featured_image: string | null
          featured_image_alt: string | null
          focus_keyword: string | null
          id: string
          page_id: string
          published: boolean | null
          published_at: string | null
          seo_description: string | null
          seo_title: string | null
          slug: string
          tags: string[] | null
          title: string
          updated_at: string
        }
        Insert: {
          author?: string | null
          content?: string | null
          created_at?: string
          excerpt?: string | null
          featured_image?: string | null
          featured_image_alt?: string | null
          focus_keyword?: string | null
          id?: string
          page_id: string
          published?: boolean | null
          published_at?: string | null
          seo_description?: string | null
          seo_title?: string | null
          slug: string
          tags?: string[] | null
          title?: string
          updated_at?: string
        }
        Update: {
          author?: string | null
          content?: string | null
          created_at?: string
          excerpt?: string | null
          featured_image?: string | null
          featured_image_alt?: string | null
          focus_keyword?: string | null
          id?: string
          page_id?: string
          published?: boolean | null
          published_at?: string | null
          seo_description?: string | null
          seo_title?: string | null
          slug?: string
          tags?: string[] | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "blog_posts_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "pages"
            referencedColumns: ["id"]
          },
        ]
      }
      page_collaborators: {
        Row: {
          created_at: string | null
          id: string
          invited_at: string | null
          invited_by: string | null
          page_id: string
          role: Database["public"]["Enums"]["collaborator_role"]
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          invited_at?: string | null
          invited_by?: string | null
          page_id: string
          role?: Database["public"]["Enums"]["collaborator_role"]
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          invited_at?: string | null
          invited_by?: string | null
          page_id?: string
          role?: Database["public"]["Enums"]["collaborator_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "page_collaborators_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "pages"
            referencedColumns: ["id"]
          },
        ]
      }
      pages: {
        Row: {
          animation_speed: string | null
          animation_style: string | null
          attributes: Json | null
          banner: string | null
          bottom_cta_all_pages: boolean | null
          bottom_cta_bg_color: string | null
          bottom_cta_bg_gradient_end: string | null
          bottom_cta_bg_gradient_start: string | null
          bottom_cta_bg_image: string | null
          bottom_cta_bg_type: string | null
          bottom_cta_description: string | null
          bottom_cta_heading: string | null
          bottom_cta_label: string | null
          bottom_cta_target: string | null
          bottom_cta_type: string | null
          business_address: string | null
          business_description: string | null
          business_email: string | null
          business_name: string | null
          business_phone: string | null
          business_website: string | null
          button_style: string | null
          canonical_url: string | null
          card_border_radius: string | null
          card_effect_style: string | null
          card_glow_enabled: boolean | null
          card_shadow_intensity: string | null
          color_accent: string | null
          color_background: string | null
          color_border: string | null
          color_button_text: string | null
          color_card_background: string | null
          color_footer_background: string | null
          color_glow: string | null
          color_gradient_end: string | null
          color_hero_overlay: string | null
          color_link: string | null
          color_primary: string | null
          color_secondary: string | null
          color_secondary_text: string | null
          color_text: string | null
          created_at: string | null
          cta_animation_type: string | null
          default_language: string | null
          enabled_languages: string[] | null
          end_date: string | null
          favicon: string | null
          floating_cta_all_pages: boolean | null
          floating_cta_label: string | null
          floating_cta_target: string | null
          floating_cta_type: string | null
          focus_keyword: string | null
          font_body: string | null
          font_heading: string | null
          footer_links: Json | null
          github_repo_name: string | null
          gradient_direction: string | null
          hero_background_type:
            | Database["public"]["Enums"]["background_type"]
            | null
          hero_blur: number | null
          hero_height: string | null
          hero_image: string | null
          hero_image_alt: string | null
          hero_layout: string | null
          hero_overlay_opacity: number | null
          hero_shadow_enabled: boolean | null
          hero_shadow_intensity: string | null
          hero_video: string | null
          id: string
          language_switcher_bg_color: string | null
          language_switcher_position: string | null
          language_switcher_style: string | null
          language_switcher_text_color: string | null
          location_text: string | null
          logo: string | null
          logo_alt: string | null
          main_cta_label: string | null
          main_cta_target: string | null
          main_cta_type: Database["public"]["Enums"]["cta_type"] | null
          og_description: string | null
          og_image: string | null
          og_image_alt: string | null
          og_title: string | null
          owner_id: string
          page_views: number | null
          robots_follow: boolean | null
          robots_index: boolean | null
          section_animation_type: string | null
          sections: Json | null
          seo_description: string | null
          seo_title: string | null
          show_bottom_cta: boolean | null
          show_floating_cta: boolean | null
          show_hero_dates: boolean | null
          show_hero_location: boolean | null
          show_hero_logo: boolean | null
          show_hero_tagline: boolean | null
          show_hero_title: boolean | null
          show_media_card: boolean | null
          social_links: Json | null
          start_date: string | null
          status: Database["public"]["Enums"]["page_status"] | null
          tagline: string | null
          title: string
          translations: Json | null
          twitter_card_type: string | null
          updated_at: string | null
        }
        Insert: {
          animation_speed?: string | null
          animation_style?: string | null
          attributes?: Json | null
          banner?: string | null
          bottom_cta_all_pages?: boolean | null
          bottom_cta_bg_color?: string | null
          bottom_cta_bg_gradient_end?: string | null
          bottom_cta_bg_gradient_start?: string | null
          bottom_cta_bg_image?: string | null
          bottom_cta_bg_type?: string | null
          bottom_cta_description?: string | null
          bottom_cta_heading?: string | null
          bottom_cta_label?: string | null
          bottom_cta_target?: string | null
          bottom_cta_type?: string | null
          business_address?: string | null
          business_description?: string | null
          business_email?: string | null
          business_name?: string | null
          business_phone?: string | null
          business_website?: string | null
          button_style?: string | null
          canonical_url?: string | null
          card_border_radius?: string | null
          card_effect_style?: string | null
          card_glow_enabled?: boolean | null
          card_shadow_intensity?: string | null
          color_accent?: string | null
          color_background?: string | null
          color_border?: string | null
          color_button_text?: string | null
          color_card_background?: string | null
          color_footer_background?: string | null
          color_glow?: string | null
          color_gradient_end?: string | null
          color_hero_overlay?: string | null
          color_link?: string | null
          color_primary?: string | null
          color_secondary?: string | null
          color_secondary_text?: string | null
          color_text?: string | null
          created_at?: string | null
          cta_animation_type?: string | null
          default_language?: string | null
          enabled_languages?: string[] | null
          end_date?: string | null
          favicon?: string | null
          floating_cta_all_pages?: boolean | null
          floating_cta_label?: string | null
          floating_cta_target?: string | null
          floating_cta_type?: string | null
          focus_keyword?: string | null
          font_body?: string | null
          font_heading?: string | null
          footer_links?: Json | null
          github_repo_name?: string | null
          gradient_direction?: string | null
          hero_background_type?:
            | Database["public"]["Enums"]["background_type"]
            | null
          hero_blur?: number | null
          hero_height?: string | null
          hero_image?: string | null
          hero_image_alt?: string | null
          hero_layout?: string | null
          hero_overlay_opacity?: number | null
          hero_shadow_enabled?: boolean | null
          hero_shadow_intensity?: string | null
          hero_video?: string | null
          id?: string
          language_switcher_bg_color?: string | null
          language_switcher_position?: string | null
          language_switcher_style?: string | null
          language_switcher_text_color?: string | null
          location_text?: string | null
          logo?: string | null
          logo_alt?: string | null
          main_cta_label?: string | null
          main_cta_target?: string | null
          main_cta_type?: Database["public"]["Enums"]["cta_type"] | null
          og_description?: string | null
          og_image?: string | null
          og_image_alt?: string | null
          og_title?: string | null
          owner_id: string
          page_views?: number | null
          robots_follow?: boolean | null
          robots_index?: boolean | null
          section_animation_type?: string | null
          sections?: Json | null
          seo_description?: string | null
          seo_title?: string | null
          show_bottom_cta?: boolean | null
          show_floating_cta?: boolean | null
          show_hero_dates?: boolean | null
          show_hero_location?: boolean | null
          show_hero_logo?: boolean | null
          show_hero_tagline?: boolean | null
          show_hero_title?: boolean | null
          show_media_card?: boolean | null
          social_links?: Json | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["page_status"] | null
          tagline?: string | null
          title?: string
          translations?: Json | null
          twitter_card_type?: string | null
          updated_at?: string | null
        }
        Update: {
          animation_speed?: string | null
          animation_style?: string | null
          attributes?: Json | null
          banner?: string | null
          bottom_cta_all_pages?: boolean | null
          bottom_cta_bg_color?: string | null
          bottom_cta_bg_gradient_end?: string | null
          bottom_cta_bg_gradient_start?: string | null
          bottom_cta_bg_image?: string | null
          bottom_cta_bg_type?: string | null
          bottom_cta_description?: string | null
          bottom_cta_heading?: string | null
          bottom_cta_label?: string | null
          bottom_cta_target?: string | null
          bottom_cta_type?: string | null
          business_address?: string | null
          business_description?: string | null
          business_email?: string | null
          business_name?: string | null
          business_phone?: string | null
          business_website?: string | null
          button_style?: string | null
          canonical_url?: string | null
          card_border_radius?: string | null
          card_effect_style?: string | null
          card_glow_enabled?: boolean | null
          card_shadow_intensity?: string | null
          color_accent?: string | null
          color_background?: string | null
          color_border?: string | null
          color_button_text?: string | null
          color_card_background?: string | null
          color_footer_background?: string | null
          color_glow?: string | null
          color_gradient_end?: string | null
          color_hero_overlay?: string | null
          color_link?: string | null
          color_primary?: string | null
          color_secondary?: string | null
          color_secondary_text?: string | null
          color_text?: string | null
          created_at?: string | null
          cta_animation_type?: string | null
          default_language?: string | null
          enabled_languages?: string[] | null
          end_date?: string | null
          favicon?: string | null
          floating_cta_all_pages?: boolean | null
          floating_cta_label?: string | null
          floating_cta_target?: string | null
          floating_cta_type?: string | null
          focus_keyword?: string | null
          font_body?: string | null
          font_heading?: string | null
          footer_links?: Json | null
          github_repo_name?: string | null
          gradient_direction?: string | null
          hero_background_type?:
            | Database["public"]["Enums"]["background_type"]
            | null
          hero_blur?: number | null
          hero_height?: string | null
          hero_image?: string | null
          hero_image_alt?: string | null
          hero_layout?: string | null
          hero_overlay_opacity?: number | null
          hero_shadow_enabled?: boolean | null
          hero_shadow_intensity?: string | null
          hero_video?: string | null
          id?: string
          language_switcher_bg_color?: string | null
          language_switcher_position?: string | null
          language_switcher_style?: string | null
          language_switcher_text_color?: string | null
          location_text?: string | null
          logo?: string | null
          logo_alt?: string | null
          main_cta_label?: string | null
          main_cta_target?: string | null
          main_cta_type?: Database["public"]["Enums"]["cta_type"] | null
          og_description?: string | null
          og_image?: string | null
          og_image_alt?: string | null
          og_title?: string | null
          owner_id?: string
          page_views?: number | null
          robots_follow?: boolean | null
          robots_index?: boolean | null
          section_animation_type?: string | null
          sections?: Json | null
          seo_description?: string | null
          seo_title?: string | null
          show_bottom_cta?: boolean | null
          show_floating_cta?: boolean | null
          show_hero_dates?: boolean | null
          show_hero_location?: boolean | null
          show_hero_logo?: boolean | null
          show_hero_tagline?: boolean | null
          show_hero_title?: boolean | null
          show_media_card?: boolean | null
          social_links?: Json | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["page_status"] | null
          tagline?: string | null
          title?: string
          translations?: Json | null
          twitter_card_type?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_edit_page: {
        Args: { _page_id: string; _user_id: string }
        Returns: boolean
      }
      can_view_page: {
        Args: { _page_id: string; _user_id: string }
        Returns: boolean
      }
      get_collaborator_role: {
        Args: { _page_id: string; _user_id: string }
        Returns: Database["public"]["Enums"]["collaborator_role"]
      }
      get_page_id_from_path: { Args: { file_path: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: never; Returns: boolean }
      is_page_collaborator: {
        Args: { _page_id: string; _user_id: string }
        Returns: boolean
      }
      is_page_owner: {
        Args: { _page_id: string; _user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user"
      background_type: "image" | "video"
      collaborator_role: "owner" | "editor" | "viewer"
      cta_type: "whatsapp" | "url" | "scroll-to-section"
      page_status: "draft" | "published"
      section_bg_type: "default" | "solid" | "gradient" | "image"
      section_layout: "card" | "full-width"
      section_type:
        | "about"
        | "location"
        | "highlights"
        | "details"
        | "gallery"
        | "links"
        | "html_block"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
      background_type: ["image", "video"],
      collaborator_role: ["owner", "editor", "viewer"],
      cta_type: ["whatsapp", "url", "scroll-to-section"],
      page_status: ["draft", "published"],
      section_bg_type: ["default", "solid", "gradient", "image"],
      section_layout: ["card", "full-width"],
      section_type: [
        "about",
        "location",
        "highlights",
        "details",
        "gallery",
        "links",
        "html_block",
      ],
    },
  },
} as const
