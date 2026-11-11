-- ============================================================================
-- Corretor com MÚLTIPLAS especialidades
--
-- Duas coisas nesta migration, e a segunda é a que estava quebrando cadastro:
--
--   1. broker_profiles.specialties (text[]) — o corretor atua em mais de um
--      segmento (residencial + lançamentos + alto padrão é o caso comum) e a
--      coluna singular só guardava um.
--
--   2. O CHECK antigo de specialty aceitava só 4 valores
--      ('luxury_residential','commercial','launches','investment'), mas o
--      wizard de onboarding oferecia 9 ('residential', 'luxury', 'land',
--      'industrial', 'rural', 'other'…). Quem escolhesse qualquer uma das
--      novas batia em violação de constraint no INSERT de broker_profiles —
--      isto é, o cadastro falhava depois da biometria. O CHECK sai e a lista
--      canônica passa a viver em src/lib/brokerSpecialties.ts, que é quem as
--      telas leem.
--
-- specialty (singular) CONTINUA existindo e sincronizada com specialties[1]:
-- a view da vitrine (20260706120000), o BrokerScheduler, o BrokerContactDialog
-- e a edge function recommend-broker-matches leem dela.
-- ============================================================================

-- 1. Constraint que barrava as especialidades novas -------------------------
ALTER TABLE public.broker_profiles
  DROP CONSTRAINT IF EXISTS broker_profiles_specialty_check;

-- 2. Coluna nova -------------------------------------------------------------
ALTER TABLE public.broker_profiles
  ADD COLUMN IF NOT EXISTS specialties text[] NOT NULL DEFAULT '{}';

COMMENT ON COLUMN public.broker_profiles.specialties IS
  'Especialidades do corretor. specialty (singular) espelha o primeiro item e é mantida para a vitrine e telas públicas.';

-- 3. Backfill: quem já tinha uma especialidade entra com ela no array --------
-- 'luxury' e 'luxury_residential' sempre foram a mesma coisa; o wizard antigo
-- gravava o primeiro e o editor de perfil o segundo. Canoniza aqui para o chip
-- não aparecer duplicado na tela.
UPDATE public.broker_profiles
   SET specialties = ARRAY[
     CASE WHEN specialty = 'luxury' THEN 'luxury_residential' ELSE specialty END
   ]
 WHERE specialty IS NOT NULL
   AND cardinality(specialties) = 0;

-- 4. Sincronia specialties[1] → specialty ------------------------------------
-- Sem isto, o corretor que salvasse pelo formulário novo sumiria da vitrine
-- (que lê a coluna singular). A trigger mantém as duas coerentes venha a
-- escrita de onde vier — inclusive de scripts e do painel do super admin.
CREATE OR REPLACE FUNCTION public.sync_broker_primary_specialty()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.specialties IS NOT NULL AND cardinality(NEW.specialties) > 0 THEN
    NEW.specialty := NEW.specialties[1];
  ELSIF NEW.specialty IS NOT NULL THEN
    -- Escrita legada, só na coluna singular: reflete de volta no array para
    -- as telas novas não mostrarem o corretor sem especialidade nenhuma.
    NEW.specialties := ARRAY[NEW.specialty];
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS sync_broker_primary_specialty_trigger ON public.broker_profiles;
CREATE TRIGGER sync_broker_primary_specialty_trigger
  BEFORE INSERT OR UPDATE OF specialty, specialties ON public.broker_profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_broker_primary_specialty();
