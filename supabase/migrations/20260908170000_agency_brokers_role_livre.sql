-- agency_brokers.role — a função do membro passa a ser texto livre.
--
-- A migration anterior (20260908160000) criou a coluna e a prendeu em
-- CHECK (role IN ('corretor','assistente','financeiro','marketing')), que é o
-- domínio do select que existia no formulário. O teste geral da plataforma
-- apontou que esse domínio não é da plataforma: quem nomeia cargo é a
-- imobiliária, e "captador", "gerente de locação" ou "estagiário de marketing"
-- não cabem em nenhuma das quatro opções. Um enum fechado aqui obriga toda
-- imobiliária a traduzir o próprio organograma para o nosso.
--
-- A coluna vira texto livre com limite de tamanho. O que continua NÃO sendo:
-- permissão. Quem pode o quê segue vindo de user_roles + RLS; `role` é rótulo
-- organizacional, e é justamente por isso que abrir o texto não abre acesso.

ALTER TABLE public.agency_brokers
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'corretor';

-- Troca o CHECK de domínio fechado por um de tamanho. Idempotente e tolerante
-- à ordem: se a migration que criou o CHECK ainda não rodou, o DROP não faz
-- nada e o ADD abaixo já deixa a coluna no formato certo.
ALTER TABLE public.agency_brokers
  DROP CONSTRAINT IF EXISTS agency_brokers_role_check;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'agency_brokers_role_len'
  ) THEN
    ALTER TABLE public.agency_brokers
      ADD CONSTRAINT agency_brokers_role_len
      CHECK (char_length(btrim(role)) BETWEEN 2 AND 40);
  END IF;
END $$;

COMMENT ON COLUMN public.agency_brokers.role IS
  'Função do membro dentro da imobiliária, nomeada por ela (texto livre, 2-40 '
  'caracteres). Rótulo organizacional — permissão vem de user_roles/RLS.';
