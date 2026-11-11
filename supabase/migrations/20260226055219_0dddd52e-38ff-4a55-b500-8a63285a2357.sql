
-- Referrals table
CREATE TABLE public.referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_user_id uuid NOT NULL,
  referral_code text NOT NULL UNIQUE,
  referred_email text,
  referred_user_id uuid,
  status text NOT NULL DEFAULT 'pending',
  reward_tier text,
  created_at timestamptz NOT NULL DEFAULT now(),
  converted_at timestamptz,
  metadata jsonb DEFAULT '{}'::jsonb
);

-- Index for fast lookup
CREATE INDEX idx_referrals_code ON public.referrals(referral_code);
CREATE INDEX idx_referrals_referrer ON public.referrals(referrer_user_id);

-- Enable RLS
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

-- Users can view their own referrals
CREATE POLICY "Users can view own referrals"
  ON public.referrals FOR SELECT
  USING (auth.uid() = referrer_user_id);

-- Users can insert referrals (for tracking clicks)
CREATE POLICY "Users can insert own referrals"
  ON public.referrals FOR INSERT
  WITH CHECK (auth.uid() = referrer_user_id);

-- System can update referrals (for conversion tracking)
CREATE POLICY "Users can update own referrals"
  ON public.referrals FOR UPDATE
  USING (auth.uid() = referrer_user_id);

-- Allow anyone to read referral codes for redirect lookup
CREATE POLICY "Anyone can lookup referral codes"
  ON public.referrals FOR SELECT
  USING (true);
