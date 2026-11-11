-- MAFUZ · confirmação de visita direta, sem biometria.
--
-- Na plataforma herdada, pending → confirmed só passava pela edge function de
-- verificação facial. Na MAFUZ os corretores são da casa: quem está com a visita
-- confirma direto no painel. Continuam proibidos: voltar para 'pending' e sair
-- de um estado final (cancelled/completed).
--
-- Rodar SOMENTE no projeto Supabase próprio da MAFUZ (ver supabase/mafuz-proprio).

CREATE OR REPLACE FUNCTION public.enforce_appointment_status_flow()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF OLD.broker_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF public.is_service_role() OR public.is_super_admin(auth.uid()) THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'pending' THEN
    RAISE EXCEPTION 'transicao_invalida';
  END IF;

  IF OLD.status IN ('cancelled', 'completed') THEN
    RAISE EXCEPTION 'transicao_invalida';
  END IF;

  -- pending → confirmed | completed | cancelled e confirmed → completed | cancelled
  RETURN NEW;
END $$;
