-- Add the platform-level `super_admin` role to the app_role enum.
--
-- This is the "White Stone super admin": a cross-agency operator who can see and
-- approve pending listings from EVERY agency (not just one tenant). Until now the
-- de-facto admin was the canonical MAFUZ agency (mafuz_main_agency_id) — see
-- docs/handoff.md §Fase 5, which planned exactly this move from a hardcoded
-- email list to a real role in user_roles.
--
-- IMPORTANT: a new enum value cannot be referenced in the SAME transaction that
-- adds it (Postgres restriction). So this migration ONLY adds the value. The
-- function/RLS/seed that USE 'super_admin' live in the next migration
-- (20260602130100_pending_approval_flow.sql), which runs in its own transaction.

ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'super_admin';
