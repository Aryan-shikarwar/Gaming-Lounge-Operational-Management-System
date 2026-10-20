/**
 * ESPL Platform Database Schema Definitions
 * 
 * Production TypeScript definitions matching PostgreSQL 16 schema.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = 'customer' | 'staff' | 'manager' | 'admin' | 'owner' | 'kitchen';
export type StationStatus = 'available' | 'occupied' | 'reserved' | 'maintenance' | 'offline';
export type BookingStatus =
  | 'pending'
  | 'payment_pending'
  | 'confirmed'
  | 'checked_in'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'no_show'
  | 'expired';
export type PaymentStatus = 'unpaid' | 'paid' | 'refunded' | 'failed' | 'cancelled';
export type TicketStatus = 'issued' | 'redeemed' | 'expired' | 'cancelled' | 'revoked';
export type CheckInStatus = 'active' | 'completed' | 'overtime' | 'cancelled';
export type OrderStatus = 'received' | 'preparing' | 'ready' | 'served' | 'cancelled';
export type LoyaltyTier = 'bronze' | 'silver' | 'gold' | 'platinum';
export type TournamentStatus = 'upcoming' | 'registrations_closed' | 'in_progress' | 'completed' | 'cancelled';
export type BracketType = 'single_elimination' | 'double_elimination' | 'round_robin';
export type PaymentProvider = 'counter' | 'razorpay' | 'upi_qr' | 'cash' | 'card';
export type NotificationType = 'booking' | 'tournament' | 'reward' | 'system';

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string;
          gamer_tag: string | null;
          phone: string | null;
          avatar_url: string | null;
          role: UserRole;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          full_name: string;
          gamer_tag?: string | null;
          phone?: string | null;
          avatar_url?: string | null;
          role?: UserRole;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          full_name?: string;
          gamer_tag?: string | null;
          phone?: string | null;
          avatar_url?: string | null;
          role?: UserRole;
          updated_at?: string;
        };
      };
      business_settings: {
        Row: {
          key: string;
          value: Json;
          description: string | null;
          updated_at: string;
        };
        Insert: {
          key: string;
          value: Json;
          description?: string | null;
          updated_at?: string;
        };
        Update: {
          key?: string;
          value?: Json;
          description?: string | null;
          updated_at?: string;
        };
      };
      station_categories: {
        Row: {
          id: string;
          slug: string;
          name: string;
          description: string | null;
          display_order: number;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          description?: string | null;
          display_order?: number;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          slug?: string;
          name?: string;
          description?: string | null;
          display_order?: number;
          is_active?: boolean;
        };
      };
      stations: {
        Row: {
          id: string;
          category_id: string;
          station_code: string;
          name: string;
          status: StationStatus;
          hardware_notes: string | null;
          is_active: boolean;
          display_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          category_id: string;
          station_code: string;
          name: string;
          status?: StationStatus;
          hardware_notes?: string | null;
          is_active?: boolean;
          display_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          category_id?: string;
          station_code?: string;
          name?: string;
          status?: StationStatus;
          hardware_notes?: string | null;
          is_active?: boolean;
          display_order?: number;
          updated_at?: string;
        };
      };
      pricing_tiers: {
        Row: {
          id: string;
          category_id: string;
          duration_minutes: number;
          base_price: number;
          is_peak_rate: boolean;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          category_id: string;
          duration_minutes: number;
          base_price: number;
          is_peak_rate?: boolean;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          category_id?: string;
          duration_minutes?: number;
          base_price?: number;
          is_peak_rate?: boolean;
          is_active?: boolean;
        };
      };
      station_addons: {
        Row: {
          id: string;
          name: string;
          description: string | null;
          price: number;
          applicable_category_id: string | null;
          max_stock: number;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string | null;
          price: number;
          applicable_category_id?: string | null;
          max_stock?: number;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          name?: string;
          description?: string | null;
          price?: number;
          applicable_category_id?: string | null;
          max_stock?: number;
          is_active?: boolean;
        };
      };
      bookings: {
        Row: {
          id: string;
          booking_code: string;
          customer_id: string | null;
          category_id: string | null;
          station_id: string | null;
          guest_name: string;
          guest_phone: string;
          guest_email: string | null;
          start_time: string;
          end_time: string;
          duration_minutes: number;
          base_station_amount: number;
          addons_amount: number;
          food_amount: number;
          discount_amount: number;
          total_amount: number;
          status: BookingStatus;
          payment_status: PaymentStatus;
          payment_method: string | null;
          check_in_time: string | null;
          check_out_time: string | null;
          cancellation_reason: string | null;
          notes: string | null;
          hold_expires_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          booking_code: string;
          customer_id?: string | null;
          category_id?: string | null;
          station_id?: string | null;
          guest_name: string;
          guest_phone: string;
          guest_email?: string | null;
          start_time: string;
          end_time: string;
          duration_minutes: number;
          base_station_amount: number;
          addons_amount?: number;
          food_amount?: number;
          discount_amount?: number;
          total_amount: number;
          status?: BookingStatus;
          payment_status?: PaymentStatus;
          payment_method?: string | null;
          notes?: string | null;
          hold_expires_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          category_id?: string | null;
          station_id?: string | null;
          status?: BookingStatus;
          payment_status?: PaymentStatus;
          check_in_time?: string | null;
          check_out_time?: string | null;
          cancellation_reason?: string | null;
          notes?: string | null;
          hold_expires_at?: string | null;
          updated_at?: string;
        };
      };
      booking_tickets: {
        Row: {
          id: string;
          booking_id: string;
          ticket_reference: string;
          token_hash: string;
          status: TicketStatus;
          issued_at: string;
          expires_at: string;
          redeemed_at: string | null;
          redeemed_by: string | null;
          assigned_resource_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          booking_id: string;
          ticket_reference: string;
          token_hash: string;
          status?: TicketStatus;
          issued_at?: string;
          expires_at: string;
          redeemed_at?: string | null;
          redeemed_by?: string | null;
          assigned_resource_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          status?: TicketStatus;
          redeemed_at?: string | null;
          redeemed_by?: string | null;
          assigned_resource_id?: string | null;
          updated_at?: string;
        };
      };
      check_ins: {
        Row: {
          id: string;
          booking_id: string;
          ticket_id: string;
          station_id: string;
          checked_in_by: string | null;
          checked_in_at: string;
          status: CheckInStatus;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          booking_id: string;
          ticket_id: string;
          station_id: string;
          checked_in_by?: string | null;
          checked_in_at?: string;
          status?: CheckInStatus;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          status?: CheckInStatus;
          notes?: string | null;
          updated_at?: string;
        };
      };
      booking_addons: {
        Row: {
          id: string;
          booking_id: string;
          addon_id: string;
          quantity: number;
          unit_price: number;
          total_price: number;
        };
        Insert: {
          id?: string;
          booking_id: string;
          addon_id: string;
          quantity?: number;
          unit_price: number;
          total_price: number;
        };
        Update: {
          quantity?: number;
          unit_price?: number;
          total_price?: number;
        };
      };
      booking_status_history: {
        Row: {
          id: string;
          booking_id: string;
          previous_status: string | null;
          new_status: string;
          changed_by: string | null;
          notes: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          booking_id: string;
          previous_status?: string | null;
          new_status: string;
          changed_by?: string | null;
          notes?: string | null;
          created_at?: string;
        };
        Update: {
          previous_status?: string | null;
          new_status?: string;
          notes?: string | null;
        };
      };
      menu_categories: {
        Row: {
          id: string;
          slug: string;
          name: string;
          display_order: number;
          is_active: boolean;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          display_order?: number;
          is_active?: boolean;
        };
        Update: {
          slug?: string;
          name?: string;
          display_order?: number;
          is_active?: boolean;
        };
      };
      menu_items: {
        Row: {
          id: string;
          category_id: string;
          name: string;
          description: string | null;
          price: number;
          is_veg: boolean;
          is_spicy: boolean;
          badge: string | null;
          serving_note: string | null;
          image_url: string | null;
          is_available: boolean;
          display_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          category_id: string;
          name: string;
          description?: string | null;
          price: number;
          is_veg?: boolean;
          is_spicy?: boolean;
          badge?: string | null;
          serving_note?: string | null;
          image_url?: string | null;
          is_available?: boolean;
          display_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          category_id?: string;
          name?: string;
          description?: string | null;
          price?: number;
          is_veg?: boolean;
          is_spicy?: boolean;
          badge?: string | null;
          serving_note?: string | null;
          image_url?: string | null;
          is_available?: boolean;
          display_order?: number;
          updated_at?: string;
        };
      };
      orders: {
        Row: {
          id: string;
          order_code: string;
          booking_id: string | null;
          customer_id: string | null;
          station_id: string | null;
          status: OrderStatus;
          total_amount: number;
          payment_status: PaymentStatus;
          delivery_location: string | null;
          order_notes: string | null;
          fulfilled_at: string | null;
          cancelled_at: string | null;
          cancelled_reason: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          order_code: string;
          booking_id?: string | null;
          customer_id?: string | null;
          station_id?: string | null;
          status?: OrderStatus;
          total_amount: number;
          payment_status?: PaymentStatus;
          delivery_location?: string | null;
          order_notes?: string | null;
          fulfilled_at?: string | null;
          cancelled_at?: string | null;
          cancelled_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          status?: OrderStatus;
          payment_status?: PaymentStatus;
          delivery_location?: string | null;
          order_notes?: string | null;
          fulfilled_at?: string | null;
          cancelled_at?: string | null;
          cancelled_reason?: string | null;
          updated_at?: string;
        };
      };
      order_items: {
        Row: {
          id: string;
          order_id: string;
          menu_item_id: string;
          item_name_snapshot: string;
          unit_price: number;
          quantity: number;
          total_price: number;
          item_notes: string | null;
        };
        Insert: {
          id?: string;
          order_id: string;
          menu_item_id: string;
          item_name_snapshot: string;
          unit_price: number;
          quantity?: number;
          total_price: number;
          item_notes?: string | null;
        };
        Update: {
          quantity?: number;
          total_price?: number;
          item_notes?: string | null;
        };
      };
      loyalty_accounts: {
        Row: {
          id: string;
          user_id: string;
          current_xp: number;
          lifetime_xp: number;
          tier: LoyaltyTier;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          current_xp?: number;
          lifetime_xp?: number;
          tier?: LoyaltyTier;
          updated_at?: string;
        };
        Update: {
          current_xp?: number;
          lifetime_xp?: number;
          tier?: LoyaltyTier;
          updated_at?: string;
        };
      };
      loyalty_transactions: {
        Row: {
          id: string;
          account_id: string;
          xp_change: number;
          amount_xp?: number;
          action_type: string;
          reference_id: string | null;
          description: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          account_id: string;
          xp_change: number;
          amount_xp?: number;
          action_type: string;
          reference_id?: string | null;
          description?: string | null;
          created_at?: string;
        };
        Update: {
          description?: string | null;
        };
      };
      rewards: {
        Row: {
          id: string;
          title: string;
          description: string;
          xp_cost: number;
          reward_type: string;
          discount_value: number;
          stock_limit: number | null;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          description: string;
          xp_cost: number;
          reward_type: string;
          discount_value?: number;
          stock_limit?: number | null;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          title?: string;
          description?: string;
          xp_cost?: number;
          reward_type?: string;
          discount_value?: number;
          stock_limit?: number | null;
          is_active?: boolean;
        };
      };
      reward_redemptions: {
        Row: {
          id: string;
          reward_id: string;
          user_id: string;
          voucher_code: string;
          status: string;
          expires_at: string;
          redeemed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          reward_id: string;
          user_id: string;
          voucher_code: string;
          status?: string;
          expires_at: string;
          redeemed_at?: string | null;
          created_at?: string;
        };
        Update: {
          status?: string;
          redeemed_at?: string | null;
        };
      };
      referrals: {
        Row: {
          id: string;
          referrer_id: string;
          referee_id: string | null;
          referral_code: string;
          status: string;
          qualifying_booking_id: string | null;
          rewarded_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          referrer_id: string;
          referee_id?: string | null;
          referral_code: string;
          status?: string;
          qualifying_booking_id?: string | null;
          rewarded_at?: string | null;
          created_at?: string;
        };
        Update: {
          status?: string;
          rewarded_at?: string | null;
        };
      };
      tournaments: {
        Row: {
          id: string;
          title: string;
          game_title: string;
          description: string | null;
          rules: string | null;
          entry_fee: number;
          prize_pool: number;
          max_participants: number;
          bracket_type: BracketType;
          status: TournamentStatus;
          start_time: string;
          end_time: string | null;
          bracket_data: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          game_title: string;
          description?: string | null;
          rules?: string | null;
          entry_fee?: number;
          prize_pool?: number;
          max_participants?: number;
          bracket_type?: BracketType;
          status?: TournamentStatus;
          start_time: string;
          end_time?: string | null;
          bracket_data?: Json;
          created_at?: string;
        };
        Update: {
          title?: string;
          game_title?: string;
          description?: string | null;
          rules?: string | null;
          entry_fee?: number;
          prize_pool?: number;
          max_participants?: number;
          bracket_type?: BracketType;
          status?: TournamentStatus;
          start_time?: string;
          end_time?: string | null;
          bracket_data?: Json;
        };
      };
      tournament_registrations: {
        Row: {
          id: string;
          tournament_id: string;
          user_id: string;
          payment_status: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          tournament_id: string;
          user_id: string;
          payment_status?: string;
          created_at?: string;
        };
        Update: {
          payment_status?: string;
        };
      };
      leaderboards: {
        Row: {
          id: string;
          game_title: string;
          season_name: string;
          user_id: string;
          rank: number;
          score: number;
          wins: number;
          losses: number;
          period_start: string;
          period_end: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          game_title: string;
          season_name?: string;
          user_id: string;
          rank?: number;
          score?: number;
          wins?: number;
          losses?: number;
          period_start?: string;
          period_end?: string | null;
          updated_at?: string;
        };
        Update: {
          rank?: number;
          score?: number;
          wins?: number;
          losses?: number;
          period_end?: string | null;
          updated_at?: string;
        };
      };
      memberships: {
        Row: {
          id: string;
          name: string;
          description: string | null;
          price: number;
          duration_days: number;
          included_hours: number;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string | null;
          price: number;
          duration_days: number;
          included_hours?: number;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          name?: string;
          description?: string | null;
          price?: number;
          duration_days?: number;
          included_hours?: number;
          is_active?: boolean;
        };
      };
      user_memberships: {
        Row: {
          id: string;
          user_id: string;
          membership_id: string;
          hours_remaining: number;
          start_date: string;
          end_date: string;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          membership_id: string;
          hours_remaining?: number;
          start_date: string;
          end_date: string;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          hours_remaining?: number;
          end_date?: string;
          is_active?: boolean;
        };
      };
      offers: {
        Row: {
          id: string;
          code: string;
          title: string;
          description: string | null;
          discount_type: 'flat' | 'percentage';
          discount_value: number;
          min_spend: number | null;
          valid_from: string;
          valid_until: string;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          code: string;
          title: string;
          description?: string | null;
          discount_type: 'flat' | 'percentage';
          discount_value: number;
          min_spend?: number | null;
          valid_from: string;
          valid_until: string;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          title?: string;
          description?: string | null;
          discount_type?: 'flat' | 'percentage';
          discount_value?: number;
          min_spend?: number | null;
          valid_until?: string;
          is_active?: boolean;
        };
      };
      payments: {
        Row: {
          id: string;
          booking_id: string | null;
          order_id: string | null;
          provider: PaymentProvider;
          provider_order_id: string | null;
          provider_payment_id: string | null;
          provider_signature: string | null;
          idempotency_key: string | null;
          amount: number;
          currency: string;
          status: string;
          refund_id: string | null;
          refund_amount: number;
          refund_reason: string | null;
          refunded_at: string | null;
          metadata: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          booking_id?: string | null;
          order_id?: string | null;
          provider?: PaymentProvider;
          provider_order_id?: string | null;
          provider_payment_id?: string | null;
          provider_signature?: string | null;
          idempotency_key?: string | null;
          amount: number;
          currency?: string;
          status?: string;
          refund_id?: string | null;
          refund_amount?: number;
          refund_reason?: string | null;
          refunded_at?: string | null;
          metadata?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          status?: string;
          provider_payment_id?: string | null;
          provider_signature?: string | null;
          refund_id?: string | null;
          refund_amount?: number;
          refund_reason?: string | null;
          refunded_at?: string | null;
          metadata?: Json;
          updated_at?: string;
        };
      };
      payment_events: {
        Row: {
          id: string;
          payment_id: string | null;
          provider: string;
          event_type: string;
          provider_event_id: string | null;
          payload: Json;
          is_processed: boolean;
          error_message: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          payment_id?: string | null;
          provider?: string;
          event_type: string;
          provider_event_id?: string | null;
          payload: Json;
          is_processed?: boolean;
          error_message?: string | null;
          created_at?: string;
        };
        Update: {
          is_processed?: boolean;
          error_message?: string | null;
        };
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          message: string;
          type: NotificationType;
          is_read: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          message: string;
          type: NotificationType;
          is_read?: boolean;
          created_at?: string;
        };
        Update: {
          is_read?: boolean;
        };
      };
      reviews: {
        Row: {
          id: string;
          user_id: string | null;
          author_name: string;
          rating: number;
          comment: string | null;
          is_verified_visit: boolean;
          is_approved: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          author_name: string;
          rating: number;
          comment?: string | null;
          is_verified_visit?: boolean;
          is_approved?: boolean;
          created_at?: string;
        };
        Update: {
          is_approved?: boolean;
        };
      };
      audit_logs: {
        Row: {
          id: string;
          actor_id: string | null;
          action: string;
          resource_type: string;
          resource_id: string;
          details: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor_id?: string | null;
          action: string;
          resource_type: string;
          resource_id: string;
          details?: Json;
          created_at?: string;
        };
        Update: {
          action?: string;
          resource_type?: string;
          resource_id?: string;
          details?: Json;
        };
      };
      games: {
        Row: {
          id: string;
          name: string;
          slug: string;
          description: string | null;
          cover_image_url: string | null;
          category_slug: string | null;
          genre: string | null;
          max_players: number;
          is_active: boolean;
          is_featured: boolean;
          display_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          description?: string | null;
          cover_image_url?: string | null;
          category_slug?: string | null;
          genre?: string | null;
          max_players?: number;
          is_active?: boolean;
          is_featured?: boolean;
          display_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          slug?: string;
          description?: string | null;
          cover_image_url?: string | null;
          category_slug?: string | null;
          genre?: string | null;
          max_players?: number;
          is_active?: boolean;
          is_featured?: boolean;
          display_order?: number;
          updated_at?: string;
        };
      };
    };
    Views: {
      loyalty_ledger: {
        Row: Database['public']['Tables']['loyalty_transactions']['Row'];
      };
      tournament_participants: {
        Row: Database['public']['Tables']['tournament_registrations']['Row'];
      };
      membership_plans: {
        Row: Database['public']['Tables']['memberships']['Row'];
      };
    };
    Functions: {
      check_booking_overlap: {
        Args: {
          p_station_id: string;
          p_start_time: string;
          p_end_time: string;
          p_exclude_booking_id?: string;
        };
        Returns: boolean;
      };
      is_staff_or_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      is_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      redeem_digital_ticket: {
        Args: {
          p_token_hash: string;
          p_staff_id: string;
          p_station_id: string;
          p_notes?: string | null;
        };
        Returns: Json;
      };
      get_category_slot_availability: {
        Args: {
          p_category_slug: string;
          p_start_time: string;
          p_end_time: string;
        };
        Returns: Json;
      };
      create_pending_booking: {
        Args: {
          p_category_slug: string;
          p_duration_minutes: number;
          p_start_time: string;
          p_guest_name: string;
          p_guest_phone: string;
          p_guest_email?: string | null;
          p_extra_controllers?: number;
          p_has_steering_wheel?: boolean;
          p_food_item_ids?: string[];
        };
        Returns: Json;
      };
      get_booking_by_code: {
        Args: {
          p_booking_code: string;
          p_guest_phone?: string | null;
        };
        Returns: Json;
      };
      cancel_pending_booking: {
        Args: {
          p_booking_code: string;
          p_guest_phone?: string | null;
        };
        Returns: Json;
      };
      extend_booking_session: {
        Args: {
          p_booking_id: string;
          p_extension_minutes: number;
          p_is_staff_override?: boolean;
          p_staff_notes?: string | null;
        };
        Returns: Json;
      };
      create_customer_order: {
        Args: {
          p_items: Json;
          p_delivery_location?: string | null;
          p_order_notes?: string | null;
          p_booking_id?: string | null;
        };
        Returns: Json;
      };
      transition_order_status: {
        Args: {
          p_order_id: string;
          p_new_status: string;
          p_reason?: string | null;
        };
        Returns: Json;
      };
      update_menu_item_availability: {
        Args: {
          p_menu_item_id: string;
          p_is_available: boolean;
        };
        Returns: Json;
      };
      update_menu_item_price: {
        Args: {
          p_menu_item_id: string;
          p_new_price: number;
        };
        Returns: Json;
      };
      is_kitchen: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      is_kitchen_or_staff: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
    };
  };
}
