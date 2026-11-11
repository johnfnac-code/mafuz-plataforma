
-- Remove the duplicate overly permissive SELECT policy
DROP POLICY "Anyone can lookup referral codes" ON public.referrals;
