-- =============================================================================
-- Vitrine de Corretores + Créditos — FASE 1 (núcleo)
-- Ver docs/vitrine-corretores-spec.md
--
-- Vitrine de até 6 slots por imóvel:
--   posição 0    = captador  (computado na leitura via fetchPropertyLister, sem linha)
--   posição 1..2 = agência   (reservadas por plano — preenchimento é fase futura;
--                             aqui só GARANTIMOS que crédito nunca ocupa essas posições)
--   posição 3..5 = crédito   (corretor gasta crédito, ocupação de 30 dias)
-- =============================================================================

-- 1. LEDGER DE CRÉDITOS — fonte da verdade do saldo -----------------------------
CREATE TABLE public.broker_credit_ledger (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broker_user_id    uuid NOT NULL,
  delta             integer NOT NULL,            -- + concede, - gasta
  reason            text NOT NULL,               -- grant | spend | refund | expire | adjust
  ref_type          text,                        -- 'vitrine_slot' | 'subscription' | 'admin'
  ref_id            uuid,
  stripe_invoice_id text,                         -- idempotência da recarga
  note              text,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_credit_ledger_broker ON public.broker_credit_ledger(broker_user_id);
CREATE UNIQUE INDEX idx_credit_ledger_invoice
  ON public.broker_credit_ledger(stripe_invoice_id) WHERE stripe_invoice_id IS NOT NULL;

-- Saldo por corretor
CREATE VIEW public.broker_credit_balances AS
  SELECT broker_user_id, COALESCE(SUM(delta), 0)::integer AS balance
  FROM public.broker_credit_ledger
  GROUP BY broker_user_id;

-- 2. ASSINATURA DO PLANO DE CRÉDITOS -------------------------------------------
CREATE TABLE public.broker_subscriptions (
  broker_user_id         uuid PRIMARY KEY,
  stripe_customer_id     text,
  stripe_subscription_id text,
  plan                   text NOT NULL,
  credits_per_cycle      integer NOT NULL DEFAULT 0,
  status                 text NOT NULL DEFAULT 'active',   -- active | past_due | canceled
  current_period_end     timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now()
);

-- 3. SLOTS DA VITRINE ----------------------------------------------------------
CREATE TABLE public.property_vitrine_slots (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id    uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  broker_user_id uuid NOT NULL,
  slot_type      text NOT NULL,                  -- 'agency' | 'credit' (captador é computado)
  position       smallint NOT NULL,              -- agency: 1..2 | credit: 3..5
  credits_spent  integer NOT NULL DEFAULT 0,
  status         text NOT NULL DEFAULT 'active',  -- active | expired | released
  occupied_at    timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
-- No máx. 1 ocupante por posição ativa → garante ≤6 e a reserva das posições de agência
CREATE UNIQUE INDEX uq_vitrine_position_active
  ON public.property_vitrine_slots(property_id, position) WHERE status = 'active';
-- Um corretor não ocupa 2 vagas ativas no mesmo imóvel
CREATE UNIQUE INDEX uq_vitrine_broker_active
  ON public.property_vitrine_slots(property_id, broker_user_id) WHERE status = 'active';
CREATE INDEX idx_vitrine_property_active
  ON public.property_vitrine_slots(property_id) WHERE status = 'active';
CREATE INDEX idx_vitrine_broker
  ON public.property_vitrine_slots(broker_user_id);
CREATE INDEX idx_vitrine_expiry
  ON public.property_vitrine_slots(expires_at) WHERE status = 'active' AND slot_type = 'credit';

-- 4. COMISSÕES GLOBAIS ---------------------------------------------------------
CREATE TABLE public.commission_settings (
  id            boolean PRIMARY KEY DEFAULT true CHECK (id),   -- linha única
  captador_pct  numeric NOT NULL DEFAULT 1.0,
  vendedor_pct  numeric NOT NULL DEFAULT 3.0,
  platform_pct  numeric NOT NULL DEFAULT 0.0,                  -- reservado p/ futuro
  updated_at    timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.commission_settings (id) VALUES (true) ON CONFLICT DO NOTHING;

-- 5. CUSTO DO CRÉDITO POR IMÓVEL (null => usa faixa por preço) ------------------
ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS vitrine_credit_cost integer;

-- 6. updated_at triggers -------------------------------------------------------
CREATE TRIGGER update_broker_subscriptions_updated_at
  BEFORE UPDATE ON public.broker_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 7. RLS -----------------------------------------------------------------------
ALTER TABLE public.broker_credit_ledger    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.broker_subscriptions    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_vitrine_slots  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commission_settings     ENABLE ROW LEVEL SECURITY;

-- Ledger: corretor lê o próprio; escrita só via RPC/service role
CREATE POLICY "Brokers read own ledger" ON public.broker_credit_ledger
  FOR SELECT USING (auth.uid() = broker_user_id);

-- Assinatura: corretor lê a própria; escrita só service role (webhook)
CREATE POLICY "Brokers read own subscription" ON public.broker_subscriptions
  FOR SELECT USING (auth.uid() = broker_user_id);

-- Vitrine: pública (a vitrine aparece no detalhe público). Corretor vê também
-- as próprias vagas não-ativas (histórico). Escrita só via RPC SECURITY DEFINER.
CREATE POLICY "Public reads active vitrine slots" ON public.property_vitrine_slots
  FOR SELECT USING (status = 'active' OR auth.uid() = broker_user_id);

-- Comissões: leitura pública (exibição); escrita só super admin
CREATE POLICY "Anyone reads commission settings" ON public.commission_settings
  FOR SELECT USING (true);
CREATE POLICY "Super admin updates commission settings" ON public.commission_settings
  FOR UPDATE USING (public.is_super_admin(auth.uid()));
