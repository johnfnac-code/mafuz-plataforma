-- ============================================================================
-- agency_profiles: CNPJ e CRECI-J passam a ser validados NO BANCO.
--
-- O teste geral registrou uma solicitação de imobiliária com CNPJ "sadasddas" e
-- CRECI-J "dsadsad" — texto puro, sem um dígito sequer — e ela entrou na fila
-- de aprovação do super admin. A validação existia só no formulário, e
-- validação que mora só no cliente não é validação: some com um render fora de
-- ordem, com o inspetor do navegador ou com um POST direto no PostgREST.
--
-- São os dois campos que identificam a empresa e a habilitação para
-- intermediar. Uma agência aprovada sem eles chega ao admin sem nada para
-- conferir — e é a verificação documental (edge function `verify-agency`) que
-- depois compara esses dígitos com o que o OCR lê do cartão.
--
-- ── POR QUE `NOT VALID` ────────────────────────────────────────────────────
-- Já existem linhas com lixo gravado. `NOT VALID` aplica a regra a todo INSERT
-- e UPDATE daqui em diante SEM recusar o que já está lá — nada é apagado e
-- nenhuma migration falha por causa do histórico. As linhas antigas continuam
-- visíveis para o admin corrigir ou recusar.
--
-- Para exigir também do passado, depois de limpar os registros:
--   ALTER TABLE public.agency_profiles VALIDATE CONSTRAINT agency_profiles_cnpj_check;
--   ALTER TABLE public.agency_profiles VALIDATE CONSTRAINT agency_profiles_creci_j_check;
--
-- A regra é sobre a QUANTIDADE DE DÍGITOS, não sobre a máscara: o formulário
-- grava "00.000.000/0001-91" e "J-12345", e um import futuro pode gravar só os
-- números. Contar dígitos aceita as duas formas e barra o texto solto.
-- ============================================================================

DO $$
BEGIN
  -- CNPJ: 14 dígitos, como no cartão. NULL segue permitido (o campo é
  -- opcional no banco; quem exige o preenchimento é o formulário).
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'agency_profiles_cnpj_check'
  ) THEN
    ALTER TABLE public.agency_profiles
      ADD CONSTRAINT agency_profiles_cnpj_check
      CHECK (
        cnpj IS NULL
        OR length(regexp_replace(cnpj, '\D', '', 'g')) = 14
      ) NOT VALID;
  END IF;

  -- CRECI-J: de 4 a 6 dígitos, a mesma faixa do CRECI de pessoa física
  -- (ver src/lib/creci.ts). Aceita o prefixo "J-" que consta do cartão.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'agency_profiles_creci_j_check'
  ) THEN
    ALTER TABLE public.agency_profiles
      ADD CONSTRAINT agency_profiles_creci_j_check
      CHECK (
        creci_j IS NULL
        OR length(regexp_replace(creci_j, '\D', '', 'g')) BETWEEN 4 AND 6
      ) NOT VALID;
  END IF;

  -- Nome da imobiliária em branco não identifica ninguém. A verificação do
  -- banco confirmou DUAS agências aprovadas com company_name = '' — elas são
  -- filtradas do dropdown do corretor por `list_agencies`, mas nada impedia
  -- que outras entrassem do mesmo jeito.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'agency_profiles_company_name_check'
  ) THEN
    ALTER TABLE public.agency_profiles
      ADD CONSTRAINT agency_profiles_company_name_check
      CHECK (length(btrim(company_name)) >= 2) NOT VALID;
  END IF;
END $$;

COMMENT ON CONSTRAINT agency_profiles_cnpj_check ON public.agency_profiles IS
  'CNPJ com 14 dígitos (máscara livre). NOT VALID: vale para escrita nova, '
  'não recusa o histórico já gravado.';
