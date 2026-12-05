-- Laser Quest Tarbes — Schéma SQL définitif (Supabase / PostgreSQL)
-- Idempotent : tables customers, bookings, booking_items (multi-TVA Hiboutik NF525), vouchers

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 1. Clients (B2C / B2B + consentement RGPD Mode Charter)
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_type TEXT NOT NULL DEFAULT 'b2c' CHECK (customer_type IN ('b2c', 'b2b')),
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  company_name TEXT,
  siret TEXT,
  marketing_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  marketing_opt_in_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_phone ON public.customers (phone);
CREATE INDEX IF NOT EXISTS idx_customers_email ON public.customers (email);
CREATE INDEX IF NOT EXISTS idx_customers_marketing_opt_in
  ON public.customers (marketing_opt_in) WHERE marketing_opt_in = TRUE;

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. Réservations (anti-surbooking 10 min via expires_at)
CREATE TABLE IF NOT EXISTS public.bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  date DATE NOT NULL,
  start_time TIME NOT NULL,
  duration_minutes INT NOT NULL DEFAULT 20 CHECK (duration_minutes > 0),
  formula_id TEXT NOT NULL,
  players_count INT NOT NULL CHECK (players_count > 0),
  is_exclusive BOOLEAN NOT NULL DEFAULT FALSE,
  age_group TEXT NOT NULL DEFAULT 'mixed' CHECK (age_group IN ('kids', 'teens', 'adults', 'mixed')),
  source TEXT NOT NULL DEFAULT 'online' CHECK (source IN ('online', 'phone')),
  charter_discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (charter_discount_percent >= 0 AND charter_discount_percent <= 100),
  total_amount_ttc NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (total_amount_ttc >= 0),
  deposit_amount_ttc NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (deposit_amount_ttc >= 0),
  paid_amount_ttc NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (paid_amount_ttc >= 0),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (
    payment_status IN ('unpaid', 'pending_payment', 'pending_link', 'deposit_paid', 'paid', 'cancelled')
  ),
  checked_in BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ,
  stripe_session_id TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bookings_code ON public.bookings (code);
CREATE INDEX IF NOT EXISTS idx_bookings_date_start_time ON public.bookings (date, start_time);
CREATE INDEX IF NOT EXISTS idx_bookings_customer_id ON public.bookings (customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_payment_status ON public.bookings (payment_status);
CREATE INDEX IF NOT EXISTS idx_bookings_expires_at ON public.bookings (expires_at) WHERE expires_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_stripe_session_id ON public.bookings (stripe_session_id) WHERE stripe_session_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_bookings_updated_at ON public.bookings;
CREATE TRIGGER trg_bookings_updated_at
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. Lignes de réservation multi-TVA (synchro Hiboutik NF525)
CREATE TABLE IF NOT EXISTS public.booking_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  quantity INT NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_ttc NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (unit_price_ttc >= 0),
  vat_rate NUMERIC(5, 2) NOT NULL DEFAULT 20.0 CHECK (vat_rate >= 0 AND vat_rate <= 100),
  hiboutik_product_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_booking_items_booking_id ON public.booking_items (booking_id);

-- 4. Bons cadeaux, bons CE et codes promo (montants TTC — HT = TTC / (1 + TVA/100))
-- Rappel fiscal France : distinguer BUU (TVA exigible à l'émission), BUM (TVA exigible à l'utilisation)
-- et remise commerciale (commercial_discount) — paramétrage fiscal/Hiboutik définitif à valider par l'expert-comptable.
CREATE TABLE IF NOT EXISTS public.vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL DEFAULT 'promo_code' CHECK (type IN ('gift_card', 'credit_note', 'promo_code')),
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  label TEXT,
  voucher_kind TEXT NOT NULL DEFAULT 'promo_fixed'
    CHECK (voucher_kind IN ('gift_voucher', 'promo_fixed', 'promo_percent', 'ce_voucher')),
  vat_regime TEXT NOT NULL DEFAULT 'commercial_discount'
    CHECK (vat_regime IN ('bum', 'buu', 'commercial_discount')),
  discount_type TEXT NOT NULL DEFAULT 'fixed_ttc'
    CHECK (discount_type IN ('fixed_ttc', 'percent')),
  discount_value NUMERIC(10, 2) NOT NULL DEFAULT 0
    CHECK (discount_value >= 0 AND (discount_type <> 'percent' OR discount_value <= 100)),
  initial_amount_ttc NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (initial_amount_ttc >= 0),
  remaining_amount_ttc NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (remaining_amount_ttc >= 0),
  max_uses INTEGER NOT NULL DEFAULT 1 CHECK (max_uses > 0),
  uses_count INTEGER NOT NULL DEFAULT 0 CHECK (uses_count >= 0),
  min_order_ttc NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (min_order_ttc >= 0),
  valid_from TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  recipient_name TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'used', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vouchers_code ON public.vouchers (code);
CREATE INDEX IF NOT EXISTS idx_vouchers_customer_id ON public.vouchers (customer_id);
CREATE INDEX IF NOT EXISTS idx_vouchers_status ON public.vouchers (status);
CREATE INDEX IF NOT EXISTS idx_vouchers_is_active ON public.vouchers (is_active);
CREATE INDEX IF NOT EXISTS idx_vouchers_voucher_kind ON public.vouchers (voucher_kind);
CREATE INDEX IF NOT EXISTS idx_vouchers_expires_at ON public.vouchers (expires_at) WHERE expires_at IS NOT NULL;

DROP TRIGGER IF EXISTS trg_vouchers_updated_at ON public.vouchers;
CREATE TRIGGER trg_vouchers_updated_at
  BEFORE UPDATE ON public.vouchers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 5. Idempotence webhooks Stripe -> Supabase -> Hiboutik NF525 (Lot 1/2)
CREATE TABLE IF NOT EXISTS public.stripe_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  booking_code TEXT,
  status TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'processed', 'failed')),
  hiboutik_sale_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_stripe_webhook_events_booking_code
  ON public.stripe_webhook_events (booking_code)
  WHERE booking_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_stripe_webhook_events_status
  ON public.stripe_webhook_events (status);

-- 6. Colonnes de suivi Stripe & synchronisation Hiboutik NF525 sur bookings (idempotent)
-- paid_amount_ttc correspond à l'acompte encaissé ou au paiement intégral.
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS stripe_session_id TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS stripe_payment_intent_id TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS paid_amount_ttc NUMERIC(10, 2) DEFAULT 0;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS hiboutik_sale_id TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS hiboutik_sync_status TEXT DEFAULT 'pending'
  CHECK (hiboutik_sync_status IN ('pending', 'synced', 'skipped', 'failed'));
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS hiboutik_synced_at TIMESTAMPTZ;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS hiboutik_last_error TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS items JSONB DEFAULT '[]'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_hiboutik_sale_id_unique
  ON public.bookings (hiboutik_sale_id)
  WHERE hiboutik_sale_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_stripe_payment_intent_id
  ON public.bookings (stripe_payment_intent_id)
  WHERE stripe_payment_intent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_hiboutik_sync_status
  ON public.bookings (hiboutik_sync_status);

-- 7. Administrateurs autorisés (Supabase Auth + garde serveur)
CREATE TABLE IF NOT EXISTS public.admin_users (
  email TEXT PRIMARY KEY,
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'staff')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_users_is_active
  ON public.admin_users (is_active)
  WHERE is_active = TRUE;

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_users_select_own" ON public.admin_users;
CREATE POLICY "admin_users_select_own"
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (LOWER(email) = LOWER(auth.email()));

-- Exemple d'initialisation manuelle d'un administrateur dans Supabase SQL Editor :
-- INSERT INTO public.admin_users (email, role) VALUES ('votre-email@laserquest-tarbes.fr', 'admin') ON CONFLICT (email) DO NOTHING;

-- 8. Traçabilité des replanifications client à iso-tarif (Chantier C — Lot 1/2)
-- Conformément à l'art. L221-28 (12°) du Code de la consommation, les activités de loisirs
-- à date déterminée ne bénéficient pas du droit de rétractation de 14 jours ;
-- la replanification autonome est une souplesse commerciale encadrée par les CGV,
-- strictement à iso-tarif (zéro impact TVA / Hiboutik NF525).
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS reschedule_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS original_start_time TIME;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS rescheduled_at TIMESTAMPTZ;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS reschedule_reason TEXT;

-- 8b. Traçabilité bons/promos et verrou d'idempotence de consommation sur bookings (Chantier E — Lot 3A)
-- Prix en TTC (`subtotal_amount_ttc`, `voucher_discount_ttc`, `total_amount_ttc`) — HT = TTC / (1 + TVA/100).
-- Traitement comptable final BUU/BUM/remise commerciale à faire valider par l'expert-comptable.
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS voucher_code TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS voucher_kind TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS voucher_vat_regime TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS subtotal_amount_ttc NUMERIC(10, 2);
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS voucher_discount_ttc NUMERIC(10, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS voucher_redeemed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_bookings_voucher_code
  ON public.bookings (voucher_code)
  WHERE voucher_code IS NOT NULL;

-- 9. Sécurité RLS strict & permissions SQL explicites (Chantier D — Lot 3/3) — idempotent
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stripe_webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "customers_admin_only" ON public.customers;
DROP POLICY IF EXISTS "bookings_admin_only" ON public.bookings;
DROP POLICY IF EXISTS "booking_items_admin_only" ON public.booking_items;
DROP POLICY IF EXISTS "vouchers_admin_only" ON public.vouchers;
DROP POLICY IF EXISTS "stripe_webhook_events_admin_only" ON public.stripe_webhook_events;

CREATE POLICY "customers_admin_only"
  ON public.customers
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE LOWER(au.email) = LOWER(auth.email())
        AND au.is_active = TRUE
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE LOWER(au.email) = LOWER(auth.email())
        AND au.is_active = TRUE
    )
  );

CREATE POLICY "bookings_admin_only"
  ON public.bookings
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE LOWER(au.email) = LOWER(auth.email())
        AND au.is_active = TRUE
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE LOWER(au.email) = LOWER(auth.email())
        AND au.is_active = TRUE
    )
  );

CREATE POLICY "booking_items_admin_only"
  ON public.booking_items
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE LOWER(au.email) = LOWER(auth.email())
        AND au.is_active = TRUE
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE LOWER(au.email) = LOWER(auth.email())
        AND au.is_active = TRUE
    )
  );

CREATE POLICY "vouchers_admin_only"
  ON public.vouchers
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE LOWER(au.email) = LOWER(auth.email())
        AND au.is_active = TRUE
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE LOWER(au.email) = LOWER(auth.email())
        AND au.is_active = TRUE
    )
  );

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Aucun accès direct anon sur les tables métier et techniques (tout passe par les routes /api/* serveur)
REVOKE ALL ON TABLE
  public.customers,
  public.bookings,
  public.booking_items,
  public.vouchers,
  public.stripe_webhook_events
FROM anon;

-- Table technique stripe_webhook_events strictement réservée au serveur (service_role)
REVOKE ALL ON TABLE public.stripe_webhook_events FROM authenticated;

GRANT SELECT ON TABLE public.admin_users TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.customers TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.bookings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.booking_items TO authenticated;

GRANT ALL PRIVILEGES ON TABLE
  public.customers,
  public.bookings,
  public.booking_items,
  public.vouchers,
  public.stripe_webhook_events,
  public.admin_users
TO service_role;

-- 10. Mode Charter : abonnés opt-in RGPD (art. L34-5 CPCE) & campagnes créneaux creux (Chantier F — Lot 1/2)
-- Montants en TTC (HT = TTC / (1 + TVA/100)) — paramétrage fiscal/Hiboutik définitif à valider par l'expert-comptable.
CREATE TABLE IF NOT EXISTS public.charter_subscribers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT,
  email TEXT,
  phone TEXT,
  preferred_channels TEXT[] NOT NULL DEFAULT ARRAY['email']::TEXT[],
  preferred_days TEXT[] DEFAULT ARRAY[]::TEXT[],
  is_subscribed BOOLEAN NOT NULL DEFAULT TRUE,
  opt_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  opt_in_source TEXT NOT NULL DEFAULT 'web_form'
    CHECK (opt_in_source IN ('web_form', 'booking_checkout', 'admin_manual')),
  unsubscribed_at TIMESTAMPTZ,
  unsubscribe_token TEXT NOT NULL UNIQUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_charter_subscribers_contact CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_charter_subscribers_email_unique
  ON public.charter_subscribers (LOWER(email))
  WHERE email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_charter_subscribers_phone_unique
  ON public.charter_subscribers (phone)
  WHERE phone IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_charter_subscribers_is_subscribed
  ON public.charter_subscribers (is_subscribed)
  WHERE is_subscribed = TRUE;

DROP TRIGGER IF EXISTS trg_charter_subscribers_updated_at ON public.charter_subscribers;
CREATE TRIGGER trg_charter_subscribers_updated_at
  BEFORE UPDATE ON public.charter_subscribers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.charter_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  target_date DATE NOT NULL,
  target_start_time TIME NOT NULL,
  target_end_time TIME,
  available_spots INTEGER NOT NULL DEFAULT 0 CHECK (available_spots >= 0),
  promo_code TEXT,
  offer_price_ttc NUMERIC(10, 2) CHECK (offer_price_ttc IS NULL OR offer_price_ttc >= 0),
  message_template TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email', 'sms', 'both')),
  recipients_count INTEGER NOT NULL DEFAULT 0 CHECK (recipients_count >= 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ready', 'sent', 'cancelled')),
  sent_at TIMESTAMPTZ,
  created_by_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_charter_campaigns_target_date
  ON public.charter_campaigns (target_date, target_start_time);

CREATE INDEX IF NOT EXISTS idx_charter_campaigns_status
  ON public.charter_campaigns (status);

DROP TRIGGER IF EXISTS trg_charter_campaigns_updated_at ON public.charter_campaigns;
CREATE TRIGGER trg_charter_campaigns_updated_at
  BEFORE UPDATE ON public.charter_campaigns
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.charter_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.charter_campaigns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "charter_subscribers_admin_only" ON public.charter_subscribers;
CREATE POLICY "charter_subscribers_admin_only"
  ON public.charter_subscribers
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE LOWER(au.email) = LOWER(auth.email())
        AND au.is_active = TRUE
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE LOWER(au.email) = LOWER(auth.email())
        AND au.is_active = TRUE
    )
  );

DROP POLICY IF EXISTS "charter_campaigns_admin_only" ON public.charter_campaigns;
CREATE POLICY "charter_campaigns_admin_only"
  ON public.charter_campaigns
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE LOWER(au.email) = LOWER(auth.email())
        AND au.is_active = TRUE
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.admin_users au
      WHERE LOWER(au.email) = LOWER(auth.email())
        AND au.is_active = TRUE
    )
  );

REVOKE ALL ON TABLE
  public.charter_subscribers,
  public.charter_campaigns
FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.charter_subscribers,
  public.charter_campaigns
TO authenticated;

GRANT ALL PRIVILEGES ON TABLE
  public.charter_subscribers,
  public.charter_campaigns
TO service_role;
