-- agency_brokers.role — a função escolhida no convite passa a ser gravada.
--
-- O card "Acessos & Equipe" sempre teve um select "Função *" com Corretor,
-- Assistente, Financeiro e Marketing, e o valor nunca chegava ao banco: o
-- insert mandava nome, e-mail, CRECI e status. O toast de sucesso ainda
-- anunciava "Fulano foi adicionado como Financeiro" — texto montado no front a
-- partir de um estado que era descartado na linha seguinte. Resultado: toda a
-- equipe entrava sem função, e a lista de membros não tinha como exibi-la.
--
-- Coluna aditiva e com default: linhas existentes viram 'corretor', que é o que
-- o formulário já trazia pré-selecionado e o que a operação de fato cadastrou
-- até aqui.

ALTER TABLE public.agency_brokers
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'corretor';

-- Restringe aos valores que o formulário oferece. Sem isto a coluna aceitaria
-- qualquer string e a próxima tela a ler `role` teria de adivinhar o domínio.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'agency_brokers_role_check'
  ) THEN
    ALTER TABLE public.agency_brokers
      ADD CONSTRAINT agency_brokers_role_check
      CHECK (role IN ('corretor', 'assistente', 'financeiro', 'marketing'));
  END IF;
END $$;

COMMENT ON COLUMN public.agency_brokers.role IS
  'Função do membro na equipe da imobiliária: corretor | assistente | financeiro | marketing.';
