-- ============================================================================
-- Curadoria: publicar deixa de ser um clique do dono do imóvel
--
-- O buraco: a policy de UPDATE de properties é `USING (auth.uid() = user_id)`,
-- sem WITH CHECK e sem nenhuma regra sobre `status`. Ou seja, o dono de um
-- imóvel `analyzing`/`pending_approval` sempre pôde gravar `status='published'`
-- direto pelo client — e o painel ainda oferecia o botão "Ativo" para isso.
-- A curadoria (análise WSI v7.1 + aprovação em pending_listings) existia, mas
-- era contornável por quem tivesse pressa, o que na prática é todo mundo.
--
-- Quem PODE publicar continua sendo:
--   • a edge function calculate-wsi (service_role, sem JWT) — é ela que dá o
--     veredito automático quando o WSI passa do corte;
--   • approve_pending_listing() — a aprovação humana, que já checa se quem
--     chama é super admin ou a agência para quem o pendente foi roteado;
--   • o importador do Imoview (service_role) — imóvel já publicado na origem;
--   • o super admin, direto;
--   • o próprio dono, para RE-publicar o que já esteve no ar (pausado,
--     reservado, vendido, alugado → ativo). A régua é `published_at`, não o
--     status: se o imóvel já foi publicado uma vez, a curadoria já passou.
--
-- Para essa régua funcionar, published_at precisa ser confiável. As duas rotas
-- legítimas já o gravam; o trigger passa a garantir isso em qualquer rota, e o
-- backfill acerta as linhas antigas — sem ele, o dono de um imóvel publicado
-- antes desta coluna não conseguiria pausar e reativar o próprio anúncio.
-- ============================================================================

-- 1. Backfill: publicado hoje = já passou pela curadoria ----------------------
UPDATE public.properties
   SET published_at = COALESCE(published_at, updated_at, created_at, now())
 WHERE status = 'published'
   AND published_at IS NULL;

-- 2. O guarda -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_listing_curation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_caller uuid := auth.uid();
BEGIN
  -- Só o caminho que coloca o imóvel no ar interessa aqui.
  IF NEW.status IS DISTINCT FROM 'published' THEN
    RETURN NEW;
  END IF;

  -- Já estava publicado: este UPDATE mexe em outra coisa.
  IF TG_OP = 'UPDATE' AND OLD.status = 'published' THEN
    RETURN NEW;
  END IF;

  -- Re-publicar o que já esteve no ar é decisão do dono.
  IF TG_OP = 'UPDATE' AND OLD.published_at IS NOT NULL THEN
    IF NEW.published_at IS NULL THEN
      NEW.published_at := OLD.published_at;
    END IF;
    RETURN NEW;
  END IF;

  -- Sem JWT = service_role (calculate-wsi, imoview-sync). É o veredito da
  -- própria curadoria, ou um imóvel que já nasce publicado na origem.
  IF v_caller IS NULL THEN
    NEW.published_at := COALESCE(NEW.published_at, now());
    RETURN NEW;
  END IF;

  IF public.is_super_admin(v_caller) THEN
    NEW.published_at := COALESCE(NEW.published_at, now());
    RETURN NEW;
  END IF;

  -- approve_pending_listing() sinaliza por aqui. Ela roda SECURITY DEFINER mas
  -- auth.uid() continua sendo o do aprovador, então sem o sinal a própria
  -- aprovação cairia nesta trava. A GUC é local à transação (set_config(...,
  -- true)), então não vaza para a conexão seguinte do pool.
  IF current_setting('app.curadoria_aprovada', true) = 'on' THEN
    NEW.published_at := COALESCE(NEW.published_at, now());
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'curadoria_pendente'
    USING ERRCODE = 'check_violation',
          HINT = 'A publicacao do imovel e decidida pela curadoria (analise WSI ou aprovador).';
END;
$$;

COMMENT ON FUNCTION public.enforce_listing_curation() IS
  'Impede que o dono do imovel publique sozinho um anuncio que ainda nao passou pela curadoria. Re-publicar (published_at ja preenchido) continua liberado.';

DROP TRIGGER IF EXISTS trg_enforce_listing_curation ON public.properties;
CREATE TRIGGER trg_enforce_listing_curation
  BEFORE INSERT OR UPDATE OF status ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.enforce_listing_curation();

-- 3. A aprovação passa a se identificar ---------------------------------------
-- Mesma função de 20260602130100, com uma linha a mais: o sinal para o trigger.
CREATE OR REPLACE FUNCTION public.approve_pending_listing(p_pending_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_caller   uuid := auth.uid();
  v_pending  public.pending_listings%ROWTYPE;
  v_property_id uuid;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  SELECT * INTO v_pending FROM public.pending_listings WHERE id = p_pending_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'pending listing % not found', p_pending_id;
  END IF;

  -- Authorization: super admin (any agency) OR the routed agency.
  IF NOT (public.is_super_admin(v_caller) OR v_caller = v_pending.agency_user_id) THEN
    RAISE EXCEPTION 'not authorized to approve this listing';
  END IF;

  -- A partir daqui esta transação É a curadoria: o trigger
  -- enforce_listing_curation deixa o UPDATE de status passar.
  PERFORM set_config('app.curadoria_aprovada', 'on', true);

  -- Reuse the linked property when present (logged low-WSI case). Otherwise create
  -- one from the pending row, owned by the approver (remote/site_anuncie case).
  IF v_pending.approved_property_id IS NOT NULL THEN
    v_property_id := v_pending.approved_property_id;
  ELSE
    INSERT INTO public.properties (
      user_id, title, address, city, neighborhood, property_type,
      bedrooms, bathrooms, parking_spots, area_total, price, description, amenities, status
    ) VALUES (
      v_caller,
      COALESCE(v_pending.title, v_pending.property_type || ' em ' || COALESCE(v_pending.neighborhood, v_pending.city)),
      v_pending.address,
      COALESCE(v_pending.city, 'Belo Horizonte'),
      COALESCE(v_pending.neighborhood, ''),
      v_pending.property_type,
      COALESCE(v_pending.bedrooms, 0),
      COALESCE(v_pending.bathrooms, 0),
      COALESCE(v_pending.parking_spots, 0),
      v_pending.area_total,
      COALESCE(v_pending.price, 0),
      v_pending.description,
      COALESCE(v_pending.amenities, '{}'),
      'draft'
    )
    RETURNING id INTO v_property_id;
  END IF;

  -- Admin/agency approval = always publish (overrides the WSI gate).
  UPDATE public.properties
     SET status = 'published', published_at = now()
   WHERE id = v_property_id;

  UPDATE public.pending_listings
     SET status = 'approved',
         reviewed_by = v_caller,
         reviewed_at = now(),
         approved_property_id = v_property_id
   WHERE id = p_pending_id;

  RETURN v_property_id;
END;
$$;
