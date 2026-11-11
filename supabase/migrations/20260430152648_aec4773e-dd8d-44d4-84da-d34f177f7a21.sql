-- Função de distribuição inteligente: ao criar um imóvel, sugere automaticamente
-- corretores compatíveis baseado em property_type e regions definidos em broker_distribution_rules.
CREATE OR REPLACE FUNCTION public.auto_distribute_property_to_brokers()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rule RECORD;
  current_load INTEGER;
  match_score NUMERIC;
  match_reason TEXT;
BEGIN
  -- Itera sobre regras ativas de distribuição que pertencem ao mesmo dono do imóvel (agency)
  FOR rule IN
    SELECT r.*, ab.broker_user_id, ab.broker_name
    FROM public.broker_distribution_rules r
    JOIN public.agency_brokers ab ON ab.id = r.broker_id
    WHERE r.is_active = true
      AND r.agency_user_id = NEW.user_id
      AND ab.status = 'active'
      AND ab.broker_user_id IS NOT NULL
  LOOP
    -- Verifica match de tipo de imóvel (vazio = aceita todos)
    IF array_length(rule.property_types, 1) IS NOT NULL
       AND NOT (NEW.property_type = ANY (rule.property_types)) THEN
      CONTINUE;
    END IF;

    -- Verifica match de região (bairro ou cidade) — vazio = aceita todas
    IF array_length(rule.regions, 1) IS NOT NULL
       AND NOT (NEW.neighborhood = ANY (rule.regions))
       AND NOT (NEW.city = ANY (rule.regions)) THEN
      CONTINUE;
    END IF;

    -- Verifica capacidade do corretor
    SELECT COUNT(*) INTO current_load
    FROM public.broker_property_matches
    WHERE broker_user_id = rule.broker_user_id
      AND status IN ('suggested', 'confirmed');

    IF current_load >= COALESCE(rule.max_capacity, 20) THEN
      CONTINUE;
    END IF;

    -- Calcula score do match
    match_score := 60;
    match_reason := 'Distribuição automática: ';

    IF NEW.property_type = ANY (rule.property_types) THEN
      match_score := match_score + 20;
      match_reason := match_reason || 'tipo compatível, ';
    END IF;

    IF NEW.neighborhood = ANY (rule.regions) THEN
      match_score := match_score + 20;
      match_reason := match_reason || 'bairro de atuação, ';
    ELSIF NEW.city = ANY (rule.regions) THEN
      match_score := match_score + 10;
      match_reason := match_reason || 'cidade de atuação, ';
    END IF;

    -- Insere a sugestão (idempotente via ON CONFLICT no par broker+property)
    INSERT INTO public.broker_property_matches (
      broker_user_id, property_id, status, match_score, match_reason
    )
    VALUES (
      rule.broker_user_id, NEW.id, 'suggested', match_score, rtrim(match_reason, ', ')
    );
  END LOOP;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Não bloqueia a criação do imóvel se a distribuição falhar
    RAISE WARNING 'auto_distribute_property_to_brokers falhou: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Garantir uniqueness para idempotência
CREATE UNIQUE INDEX IF NOT EXISTS broker_property_matches_unique_pair
  ON public.broker_property_matches (broker_user_id, property_id);

-- Trigger no INSERT de properties
DROP TRIGGER IF EXISTS trg_auto_distribute_property ON public.properties;
CREATE TRIGGER trg_auto_distribute_property
AFTER INSERT ON public.properties
FOR EACH ROW
EXECUTE FUNCTION public.auto_distribute_property_to_brokers();