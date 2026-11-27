import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Home, User, Camera, MapPin, Sparkles, ShieldCheck, FileUp, X as XIcon, Loader2, Box, Calculator } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Navbar from "@/components/Navbar";

import PhotoUpload from "@/components/PhotoUpload";
import { PublicationChecklist } from "@/components/listing/PublicationChecklist";
import { AMENITY_OPTIONS, AMENITY_CATEGORY_LABEL, getAmenityLabel } from "@/data/amenities";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { z } from "zod";
import { BRAND_NAME, BRAND_AI_NAME } from "@/lib/brand";
import { CONTACT } from "@/lib/contact";
import { avisarLeadSite } from "@/lib/leadSite";
import {
  clearListingPrefill, formatPriceBRL, hasPrefillContent, readListingPrefill, type ListingPrefill,
} from "@/lib/listingPrefill";
import {
  formatPhoneBR,
  isValidPhoneBR,
  PHONE_ERROR_MESSAGE,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
} from "@/lib/phone";
import {
  formatCurrencyInput,
  formatAreaInput,
  isValidArea,
  areaErrorMessage,
  areaToM2,
  parseArea,
  AREA_UNIT_LABEL,
  type AreaUnit,
  FLOOR_OPTIONS,
  clampDescription,
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  MAX_PHOTOS,
} from "@/lib/listingFields";
import { conditionalRequirements, requiredMark } from "@/lib/listingRequired";
import {
  saveListingDraft, loadListingDraft, clearListingDraft, draftHasContent,
  RASCUNHO_VISITANTE, marcarEnvioPendente, envioPendente, limparEnvioPendente,
} from "@/lib/listingDraft";
import { apagarFotosLocais, enviarFotos, limparFotosAntigas, ehFotoLocal } from "@/lib/fotosRascunho";
import { linkGabi, msgAnuncio } from "@/lib/mensagensGabi";

type Step = "personal" | "property" | "details" | "differentials" | "photos" | "review";

const steps: { id: Step; label: string; icon: React.ElementType }[] = [
  { id: "personal", label: "Seus Dados", icon: User },
  { id: "property", label: "Localização", icon: MapPin },
  { id: "details", label: "Detalhes", icon: Home },
  { id: "differentials", label: "Diferenciais", icon: Sparkles },
  { id: "photos", label: "Fotos", icon: Camera },
  { id: "review", label: "Revisão", icon: Check },
];

/** Valor do "Outros" nos selects que aceitam texto livre. */
const OTHER_OPTION = "Outros";

/**
 * Tipos de imóvel. "Casa em Condomínio" faltava e é uma das tipologias mais
 * procuradas na praça da marca (Alphaville, Vila da Serra) — sem ela o
 * anunciante marcava "Casa", e a busca por condomínio fechado não o encontrava.
 */
const PROPERTY_TYPES = [
  "Andar Corporativo", "Andar Corrido", "Apartamento", "Apartamento Duplex",
  "Área Privativa", "Casa", "Casa em Condomínio", "Chácara", "Cobertura",
  "Fazenda", "Flat", "Haras", "Loft", "Loja", "Lote", "Lote em Condomínio",
  "Prédio", "Rancho", "Sala", "Sítio", "Studio", "Terreno", OTHER_OPTION,
];

const DESTINATIONS = [
  { value: "residencial", label: "Residencial" },
  { value: "comercial", label: "Comercial" },
  { value: "residencial_comercial", label: "Residencial e Comercial" },
  { value: "industrial", label: "Industrial" },
  { value: "rural", label: "Rural" },
  { value: "temporada", label: "Temporada" },
  { value: OTHER_OPTION, label: "Outros" },
];

/**
 * O tipo que descreve o imóvel: o escrito à mão quando a escolha foi "Outros".
 *
 * Campos opcionais na assinatura porque os `.refine` encadeados do zod entregam
 * o objeto parcial — e este mesmo helper é usado lá e no componente.
 */
const effectivePropertyType = (f: { propertyType?: string; propertyTypeOther?: string }): string =>
  f.propertyType === OTHER_OPTION ? (f.propertyTypeOther ?? "").trim() : (f.propertyType ?? "");

const personalSchema = z.object({
  name: z.string().min(2, "Nome obrigatório"),
  email: z.string().email("Email inválido"),
  phone: z.string().trim().refine(isValidPhoneBR, PHONE_ERROR_MESSAGE),
});

const propertySchema = z.object({
  address: z.string().min(5, "Endereço obrigatório"),
  // Número era opcional e dava para avançar sem ele — o imóvel entrava sem
  // endereço completo, o que quebra geocodificação e a visita do corretor.
  // "s/n" é aceito porque existe (rural, lote sem numeração oficial).
  number: z.string().trim().min(1, "Número obrigatório"),
  city: z.string().min(2, "Cidade obrigatória"),
  neighborhood: z.string().min(2, "Bairro obrigatório"),
});

/**
 * Detalhes. O que passou a ser exigido e por quê:
 *
 * - `propertyTypeOther` / `destinationOther`: escolher "Outros" e não escrever
 *   qual grava literalmente "Outros" — sem valor para busca nem para a Gabi IA,
 *   que é justamente quem consome esses campos.
 * - `parking` e `description`: eram opcionais. Vaga é filtro de busca comum, e
 *   descrição é o que a IA lê para recomendar.
 *
 * Ficam opcionais os que não se aplicam a todo imóvel: complemento, suítes,
 * andar (casa não tem), área externa, área do lote (apartamento não tem),
 * condomínio (casa não tem) e IPTU (isento existe). Exigir esses obrigaria o
 * anunciante a inventar número — pior que o campo em branco.
 */
const detailsSchema = z
  .object({
    propertyType: z.string().min(1, "Tipo obrigatório"),
    propertyTypeOther: z.string(),
    destination: z.string().min(1, "Destinação obrigatória"),
    destinationOther: z.string(),
    bedrooms: z.string(),
    bathrooms: z.string(),
    // Suítes passou a ser exigida: o select tem "0", então informar não obriga
    // ninguém a inventar — e a Gabi IA usa suíte como um dos cortes de busca.
    suites: z.string().min(1, "Obrigatório"),
    parking: z.string().min(1, "Obrigatório"),
    floor: z.string(),
    lotArea: z.string(),
    condoFee: z.string(),
    // IPTU sempre exigido: isento se informa como zero, e é despesa que o
    // comprador precisa ver antes de visitar.
    iptu: z.string().min(1, "Informe o IPTU (zero se isento)"),
    area: z.string().min(1, "Área obrigatória"),
    price: z.string().min(1, "Preço obrigatório"),
    description: z
      .string()
      .trim()
      .min(DESCRIPTION_MIN, `Descreva o imóvel em ao menos ${DESCRIPTION_MIN} caracteres`)
      .max(DESCRIPTION_MAX, `Máximo de ${DESCRIPTION_MAX} caracteres`),
  })
  .refine(d => d.propertyType !== OTHER_OPTION || d.propertyTypeOther.trim().length >= 2, {
    path: ["propertyTypeOther"],
    message: "Escreva qual é o tipo do imóvel",
  })
  .refine(d => d.destination !== OTHER_OPTION || d.destinationOther.trim().length >= 2, {
    path: ["destinationOther"],
    message: "Escreva qual é a destinação",
  })
  .refine(d => isValidArea(d.area), {
    path: ["area"],
    message: areaErrorMessage(),
  })
  // ── Obrigatoriedade condicional (ver lib/listingRequired) ────────────────
  // Cobrar andar de uma casa ou área de lote de um apartamento não produz
  // rigor: produz número inventado, que é pior que campo vazio para a Gabi IA —
  // o vazio ela ignora, o chute ela consome como fato. Cada campo é exigido de
  // quem de fato o tem.
  .refine(d => !conditionalRequirements(effectivePropertyType(d)).rooms || d.bedrooms.length > 0, {
    path: ["bedrooms"], message: "Obrigatório",
  })
  .refine(d => !conditionalRequirements(effectivePropertyType(d)).rooms || d.bathrooms.length > 0, {
    path: ["bathrooms"], message: "Obrigatório",
  })
  .refine(d => !conditionalRequirements(effectivePropertyType(d)).floor || d.floor.length > 0, {
    path: ["floor"], message: "Informe o andar",
  })
  .refine(d => !conditionalRequirements(effectivePropertyType(d)).lotArea || d.lotArea.length > 0, {
    path: ["lotArea"], message: "Informe a área do lote",
  })
  .refine(d => !conditionalRequirements(effectivePropertyType(d)).condoFee || d.condoFee.length > 0, {
    path: ["condoFee"], message: "Informe o condomínio (zero se não houver)",
  });

const createEmptyForm = () => ({
  // Personal
  name: "", email: "", phone: "",
  // Property location
  address: "", city: "", neighborhood: "",
  cep: "", number: "", complement: "",
  // Details
  propertyType: "", propertyTypeOther: "",
  purpose: "sell", // Vender / Alugar
  destination: "residencial", // Residencial / Comercial / etc
  destinationOther: "",
  // Unidade da área do lote: fazenda e grande lote se medem em hectare, e o
  // campo só aceitava m² — 40 ha viravam "400000" digitados à mão.
  lotAreaUnit: "m2" as AreaUnit,
  bedrooms: "", suites: "", bathrooms: "", parking: "",
  floor: "",
  area: "", externalArea: "", lotArea: "",
  price: "", condoFee: "", iptu: "",
  acceptsExchange: false, acceptsFinancing: false, occupied: false,
  description: "",
  // Differentials (multi-select; alimentam properties.amenities + amenities_score do MFI)
  amenities: [] as string[],
  // Photos
  photos: [] as string[],
  // Required ownership docs (matrícula / IPTU / conta de luz) — uploaded after property is created
  verifiedDocs: [] as { name: string; file: File; type: "energy" | "iptu" }[],
});

type ListingFormData = ReturnType<typeof createEmptyForm>;

/** Aplica o rascunho da calculadora por cima do formulário vazio. */
const applyPrefill = (base: ListingFormData, p: ListingPrefill | null): ListingFormData =>
  p
    ? {
        ...base,
        cep: p.cep || "",
        address: p.address || "",
        number: p.number || "",
        city: p.city || "",
        neighborhood: p.neighborhood || "",
        propertyType: p.propertyType || "",
        area: p.area || "",
        price: p.price || "",
        bedrooms: p.bedrooms || "",
        suites: p.suites || "",
        bathrooms: p.bathrooms || "",
        parking: p.parking || "",
        amenities: [...(p.amenities || [])],
      }
    : base;

/**
 * "R$ 1.500.000" / "1.500.000,00" → 1500000.
 * O parseFloat direto lia "1.500.000" como 1,5 — justamente o formato que o
 * placeholder do campo pede.
 */
const parsePriceBRL = (raw: string): number => {
  const cleaned = (raw || "").replace(/[^\d.,]/g, "");
  if (!cleaned) return 0;
  // Com vírgula, o padrão é pt-BR: ponto é milhar, vírgula é centavo. Sem
  // vírgula, ponto seguido de 3 dígitos também é milhar ("1.500.000").
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned.replace(/\.(?=\d{3}(\D|$))/g, "");
  const n = parseFloat(normalized);
  return Number.isFinite(n) ? n : 0;
};

/** Primeiro passo que ainda tem campo obrigatório em branco. */
const firstIncompleteStep = (data: ListingFormData): Step => {
  if (!personalSchema.safeParse(data).success) return "personal";
  if (!propertySchema.safeParse(data).success) return "property";
  if (!detailsSchema.safeParse(data).success) return "details";
  return "photos";
};

const ListPropertyPage = () => {
  const { user, profile, roles, loading: authLoading, rolesLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [currentStep, setCurrentStep] = useState<Step>("personal");
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [outcome, setOutcome] = useState<"analyzing" | "published" | "aprovacao" | "pending">("analyzing");
  const [isLoading, setIsLoading] = useState(false);
  const [cepLoading, setCepLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  /* Rascunho vindo da calculadora: state da rota no caminho direto,
     sessionStorage quando o usuário passou pelo login no meio do caminho. */
  const [prefill, setPrefill] = useState<ListingPrefill | null>(() => {
    const fromRoute = (location.state as { listingPrefill?: ListingPrefill } | null)?.listingPrefill;
    const candidate = fromRoute ?? readListingPrefill();
    return hasPrefillContent(candidate) ? candidate : null;
  });

  const [formData, setFormData] = useState<ListingFormData>(() =>
    applyPrefill(createEmptyForm(), prefill)
  );

  /**
   * Rascunho recuperado — sete passos de formulário não podem morrer com a
   * desmontagem da página.
   *
   * O relato foi pela demonstração 3D ("clico no X e perco o cadastro"), mas o
   * caminho é só um dos vários: Voltar do navegador, recarregar sem querer,
   * chunk recarregado após deploy, sessão piscando. Ver lib/listingDraft.
   *
   * Vem `null` até o efeito de restauração rodar; quando tem valor, a página
   * mostra o aviso de que o preenchimento anterior voltou.
   */
  const [draftRestored, setDraftRestored] = useState(false);
  /** Trava a gravação até a restauração acontecer, para não salvar em cima. */
  const draftReady = useRef(false);
  /** Estado (e não só ref) para o envio automático rodar já com o formulário restaurado. */
  const [rascunhoPronto, setRascunhoPronto] = useState(false);
  /** Fotos que não subiram no envio (aviso na tela de sucesso). */
  const [fotosFalharam, setFotosFalharam] = useState(0);
  /** Quem ainda não entrou guarda o rascunho como visitante; depois do login ele passa para a conta. */
  const donoRascunho = user?.id ?? RASCUNHO_VISITANTE;

  // A partir do primeiro clique/tecla do usuário paramos de mexer no passo atual.
  const userTouchedRef = useRef(false);

  // Quem clica em Anunciar preenche todos os passos primeiro. O login só é pedido
  // no envio, e só para quem ainda não entrou (corretor, administração ou
  // proprietário logado enviam direto). As fotos ficam no navegador até lá.

  /**
   * Restaura o rascunho — uma vez, quando o usuário é conhecido.
   *
   * O prefill da calculadora tem precedência: quem acabou de vir de lá está
   * anunciando AQUELE imóvel, e sobrepor com um rascunho antigo trocaria o
   * imóvel debaixo da pessoa.
   */
  useEffect(() => {
    if (authLoading || draftReady.current) return;
    draftReady.current = true;
    void limparFotosAntigas();
    if (prefill) { setRascunhoPronto(true); return; }

    const vazio = createEmptyForm() as unknown as Record<string, unknown>;
    const temConteudo = (r: { form: ListingFormData } | null) =>
      !!r && draftHasContent(r.form as unknown as Record<string, unknown>, vazio);
    let draft = loadListingDraft<ListingFormData>(donoRascunho);
    // Acabou de entrar na conta: o que foi preenchido como visitante passa a ser dele.
    if (user && !temConteudo(draft)) {
      const doVisitante = loadListingDraft<ListingFormData>(RASCUNHO_VISITANTE);
      if (temConteudo(doVisitante)) {
        draft = doVisitante;
        clearListingDraft(RASCUNHO_VISITANTE);
      }
    }
    if (!draft || !temConteudo(draft)) { setRascunhoPronto(true); return; }

    setFormData(prev => ({
      ...prev,
      ...draft.form,
      // `verifiedDocs` carrega objetos File, que não sobrevivem a JSON: o que
      // vier do rascunho não tem os arquivos, então mantém o do estado atual.
      verifiedDocs: prev.verifiedDocs,
    }));
    if (draft.step) setCurrentStep(draft.step as Step);
    setDraftRestored(true);
    setRascunhoPronto(true);
  }, [authLoading, user, prefill, donoRascunho]);

  /**
   * Grava o rascunho a cada mudança. Sem debounce de propósito: é uma escrita
   * em localStorage de alguns KB, mais barata que perder o formulário — e o
   * evento que apaga tudo (fechar a camada 3D, Voltar do navegador) não avisa
   * antes para dar tempo de um timer disparar.
   */
  useEffect(() => {
    if (authLoading || !rascunhoPronto || isSubmitted) return;
    saveListingDraft(donoRascunho, currentStep, formData as unknown as Record<string, unknown>);
  }, [authLoading, rascunhoPronto, donoRascunho, currentStep, formData, isSubmitted]);

  // Contato: a calculadora não pergunta, mas o perfil já sabe. Só preenche
  // campo vazio — nunca sobrescreve o que a pessoa digitou.
  useEffect(() => {
    if (!user) return;
    setFormData((prev) => {
      const name = prev.name || profile?.full_name || "";
      const email = prev.email || profile?.email || user.email || "";
      const phone = prev.phone || formatPhoneBR(profile?.phone || "");
      // Devolver `prev` quando nada muda evita um render a cada disparo do
      // efeito. Sem isso, o estado era recriado mesmo sem alteração — e
      // qualquer render que trocasse a identidade de `user` (um provider sem
      // memo, por exemplo) fechava um ciclo efeito → setState → efeito.
      if (name === prev.name && email === prev.email && phone === prev.phone) return prev;
      return { ...prev, name, email, phone };
    });
  }, [profile, user]);

  /* Chegando pré-preenchido, clicar "Continuar" em telas já prontas é trabalho
     à toa: avançamos até o primeiro campo que ainda falta. Só para frente, e só
     enquanto o usuário não navegou nem editou nada — assim o perfil que carrega
     depois ainda conta, mas ninguém é arrastado no meio da digitação. */
  useEffect(() => {
    if (!prefill || userTouchedRef.current) return;
    const target = firstIncompleteStep(formData);
    setCurrentStep((cur) =>
      steps.findIndex((s) => s.id === target) > steps.findIndex((s) => s.id === cur) ? target : cur
    );
  }, [prefill, formData]);

  /** Descarta o rascunho e recomeça em branco (mantendo o contato já resolvido). */
  const discardPrefill = () => {
    userTouchedRef.current = true;
    clearListingPrefill();
    setPrefill(null);
    setFormData((prev) => ({
      ...createEmptyForm(),
      name: prev.name, email: prev.email, phone: prev.phone,
    }));
    setErrors({});
    setCurrentStep("personal");
  };

  // ViaCEP autocomplete: roda no onBlur do campo CEP. Preenche address/city/neighborhood
  // se o usuário ainda não tiver editado manualmente esses campos (não sobrescreve).
  const lookupCep = async (rawCep: string) => {
    const clean = rawCep.replace(/\D/g, "");
    if (clean.length !== 8) return;
    setCepLoading(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
      const data = await res.json();
      if (data?.erro) return;
      setFormData((prev) => ({
        ...prev,
        address: prev.address || data.logradouro || "",
        city: prev.city || data.localidade || "",
        neighborhood: prev.neighborhood || data.bairro || "",
        complement: prev.complement || data.complemento || "",
      }));
    } catch {
      // silencioso: usuário pode preencher manualmente
    } finally {
      setCepLoading(false);
    }
  };

  const toggleAmenity = (id: string) => {
    userTouchedRef.current = true;
    setFormData((prev) => ({
      ...prev,
      amenities: prev.amenities.includes(id)
        ? prev.amenities.filter((a) => a !== id)
        : [...prev.amenities, id],
    }));
  };

  const currentStepIndex = steps.findIndex((s) => s.id === currentStep);
  const progress = ((currentStepIndex + 1) / steps.length) * 100;

  /**
   * O que ESTE tipo de imóvel precisa informar — ver lib/listingRequired.
   * Andar, área de lote e condomínio só são exigidos de quem os tem: cobrar de
   * quem não tem produz número inventado, e chute é pior que branco para a WS
   * IA (o branco ela ignora, o chute ela consome como fato).
   */
  const exigido = conditionalRequirements(effectivePropertyType(formData));

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const target = e.target as HTMLInputElement;
    const { name, value, type } = target;
    const newValue = type === "checkbox" ? target.checked : value;
    userTouchedRef.current = true;
    setFormData((prev) => ({ ...prev, [name]: newValue as never }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: "" }));
    }
  };

  /**
   * Grava um valor já mascarado, limpando o erro do campo como o handleChange
   * faz. Os campos com máscara não podem passar pelo handleChange genérico:
   * ele grava `e.target.value` cru, desfazendo a formatação a cada tecla.
   */
  const setMasked = (name: keyof ListingFormData, value: string) => {
    userTouchedRef.current = true;
    setFormData((prev) => ({ ...prev, [name]: value as never }));
    if (errors[name as string]) {
      setErrors((prev) => ({ ...prev, [name as string]: "" }));
    }
  };

  const validateStep = (): boolean => {
    setErrors({});
    let result;

    switch (currentStep) {
      case "personal":
        result = personalSchema.safeParse(formData);
        break;
      case "property":
        result = propertySchema.safeParse(formData);
        break;
      case "details":
        result = detailsSchema.safeParse(formData);
        break;
      default:
        return true;
    }

    if (result && !result.success) {
      const fieldErrors: Record<string, string> = {};
      result.error.errors.forEach((err) => {
        if (err.path[0]) {
          fieldErrors[err.path[0] as string] = err.message;
        }
      });
      setErrors(fieldErrors);
      return false;
    }

    return true;
  };

  const nextStep = () => {
    userTouchedRef.current = true;
    if (!validateStep()) return;

    const nextIndex = currentStepIndex + 1;
    if (nextIndex < steps.length) {
      setCurrentStep(steps[nextIndex].id);
    }
  };

  const prevStep = () => {
    userTouchedRef.current = true;
    const prevIndex = currentStepIndex - 1;
    if (prevIndex >= 0) {
      setCurrentStep(steps[prevIndex].id);
    }
  };

  /** Primeiro passo com campo obrigatório inválido (null = tudo certo). */
  const passoComErro = (): Step | null => {
    const checagens: Array<[Step, z.ZodTypeAny]> = [["personal", personalSchema], ["property", propertySchema], ["details", detailsSchema]];
    for (const [passo, schema] of checagens) {
      const r = schema.safeParse(formData);
      if (!r.success) {
        const fieldErrors: Record<string, string> = {};
        r.error.errors.forEach((err) => { if (err.path[0]) fieldErrors[err.path[0] as string] = err.message; });
        setErrors(fieldErrors);
        return passo;
      }
    }
    return null;
  };

  const handleSubmit = async () => {
    const pendente = passoComErro();
    if (pendente) {
      setCurrentStep(pendente);
      return;
    }
    // Tudo preenchido e sem login: guarda o anúncio e pede a conta. Na volta, ele
    // é enviado sozinho (efeito de envio automático, mais abaixo).
    if (!user) {
      saveListingDraft(RASCUNHO_VISITANTE, "review", formData as unknown as Record<string, unknown>);
      marcarEnvioPendente();
      navigate("/login?redirect=/venda-seu-imovel&modo=signup&motivo=anuncio");
      return;
    }
    setIsLoading(true);
    // Fotos guardadas no navegador sobem depois que o imóvel existe (pasta do imóvel).
    let fotos = formData.photos.filter((f) => !ehFotoLocal(f));
    // Equipe MAFUZ (corretor ou administração): o anúncio vai direto ao ar e conta
    // como captação de quem cadastrou. Proprietário continua passando pela aprovação.
    const equipe = roles.some((r) => ["broker", "agency", "super_admin"].includes(String(r)));
    try {
      // Sem a regra de banco que libera a equipe MAFUZ, o gatilho da curadoria recusa a
      // publicação direta de quem não é super admin ("curadoria_pendente"). Nesse caso o
      // imóvel não se perde: entra em Novos imóveis › Aprovações e a administração publica.
      let foiParaAprovacao = !equipe;
      const montarImovel = (publicar: boolean) => ({
        user_id: user.id,
        /* Captador = quem anunciou, mas SÓ se quem anunciou for corretor.
           Antes ia sempre `user.id`, e o proprietário que anuncia o próprio
           imóvel saía apontado como corretor dele mesmo. Isso tinha dois
           efeitos ruins: o painel o chamava de "corretor responsável", e o
           imóvel nunca entrava no pool de captação — list_capture_pool exige
           listing_broker_id IS NULL, então nenhum corretor jamais o via. */
        listing_broker_id: equipe ? user.id : null,
        listing_type: formData.purpose === "rent" ? "rent" : "sale",
        // "Outros" no título viraria "Outros em Sion". O tipo que o anunciante
        // escreveu é o que descreve o imóvel — e é o que a IA lê.
        title: `${effectivePropertyType(formData)} em ${formData.neighborhood}`,
        address: formData.address,
        city: formData.city,
        neighborhood: formData.neighborhood,
        property_type: effectivePropertyType(formData) || "apartment",
        bedrooms: parseInt(formData.bedrooms) || 0,
        bathrooms: parseInt(formData.bathrooms) || 0,
        // parseArea e não parseFloat: agora o campo aceita decimal em pt-BR, e
        // parseFloat("1.234,56") devolve 1.234 — o imóvel entrava com 1 m².
        area_total: parseArea(formData.area) ?? 0,
        price: parsePriceBRL(formData.price),
        description: formData.description,
        amenities: formData.amenities,
        // Proprietário: aprovação do administrador antes de ir ao ar. Equipe: publica na hora.
        status: publicar ? "published" : "pending_approval",
        ...(publicar ? { published_at: new Date().toISOString() } : {}),
        boost_plan: "none",
      });
      let { data: propData, error } = await supabase.from("properties").insert(montarImovel(equipe)).select("id").single();
      if (error && equipe && /curadoria/i.test(`${error.message} ${error.details ?? ""} ${error.hint ?? ""}`)) {
        foiParaAprovacao = true;
        ({ data: propData, error } = await supabase.from("properties").insert(montarImovel(false)).select("id").single());
      }
      if (error) throw error;

      // Fotos: sobem agora, na pasta do imóvel (é o que a regra do armazenamento
      // aceita), e só depois viram as fotos do anúncio.
      if (propData) {
        const envio = await enviarFotos(formData.photos, async (caminho, arquivo) => {
          const { error: upErr } = await supabase.storage.from("property-images").upload(caminho, arquivo, { contentType: arquivo.type || undefined });
          if (upErr) return null;
          return supabase.storage.from("property-images").getPublicUrl(caminho).data?.publicUrl ?? null;
        }, propData.id);
        fotos = envio.urls;
        setFotosFalharam(envio.falhas);
      }

      // Save uploaded photos to property_images
      if (propData && fotos.length > 0) {
        const imageRows = fotos.map((url, i) => ({
          property_id: propData.id,
          user_id: user.id,
          file_url: url,
          sort_order: i,
          is_cover: i === 0,
          label: i === 0 ? "Capa" : `Foto ${i + 1}`,
        }));
        await supabase.from("property_images").insert(imageRows);
      }

      // Upload ownership docs to documents bucket + insert property_documents rows.
      // calculate-wsi reads these to bump documentation_score.
      if (propData && formData.verifiedDocs.length > 0) {
        const DOC_META: Record<"energy" | "iptu", { type: string; label: string }> = {
          energy: { type: "energia", label: "Conta de Energia" },
          iptu:   { type: "iptu",    label: "IPTU" },
        };
        for (const doc of formData.verifiedDocs) {
          const ext = doc.file.name.split(".").pop() || "pdf";
          const meta = DOC_META[doc.type];
          const path = `${propData.id}/${meta.type}-${Date.now()}.${ext}`;
          const { error: upErr } = await supabase.storage.from("documents").upload(path, doc.file);
          if (upErr) continue;
          const { data: urlData } = supabase.storage.from("documents").getPublicUrl(path);
          await supabase.from("property_documents").insert({
            property_id: propData.id,
            user_id: user.id,
            doc_type: meta.type,
            doc_label: meta.label,
            file_url: urlData?.publicUrl || path,
            status: "uploaded",
            uploaded_at: new Date().toISOString(),
          });
        }
      }

      // Fila de aprovação do painel (Imóveis Pendentes), já ligada ao imóvel criado.
      if (propData) {
        const priceNum = parsePriceBRL(formData.price) || null;
        const { data: agencia } = await supabase.rpc("mafuz_main_agency_id");
        await supabase.from("pending_listings").insert({
          agency_user_id: (agencia as string | null) ?? user.id,
          approved_property_id: propData.id,
          owner_name: formData.name,
          owner_email: formData.email || null,
          owner_phone: formData.phone,
          purpose: formData.purpose === "rent" ? "rent" : "sell",
          property_type: effectivePropertyType(formData) || "apartment",
          title: `${effectivePropertyType(formData)} em ${formData.neighborhood}`,
          address: [formData.address, formData.number, formData.complement].filter(Boolean).join(", "),
          city: formData.city,
          neighborhood: formData.neighborhood,
          cep: formData.cep || null,
          bedrooms: parseInt(formData.bedrooms) || 0,
          suites: parseInt(formData.suites) || 0,
          bathrooms: parseInt(formData.bathrooms) || 0,
          parking_spots: parseInt(formData.parking) || 0,
          area_total: parseArea(formData.area) ?? null,
          area_built: parseFloat(formData.externalArea) || null,
          price: priceNum,
          condominium_fee: parsePriceBRL(formData.condoFee) || null,
          iptu: parsePriceBRL(formData.iptu) || null,
          description: formData.description,
          photos: fotos,
          amenities: formData.amenities,
          // Captação da equipe entra já aprovada (registro da captação); a do proprietário, pendente.
          status: foiParaAprovacao ? "pending" : "approved",
          source: equipe ? "painel_captacao" : "site_anuncie",
          ...(!foiParaAprovacao ? { reviewed_by: user.id, reviewed_at: new Date().toISOString() } : {}),
        }).then(() => undefined, () => undefined);

        // Mafuz Index (MFI) para ajudar a curadoria. No backend próprio da MAFUZ a
        // função nunca publica sozinha; no backend antigo ela ainda publicaria com
        // nota alta, por isso só roda quando VITE_BACKEND_PROPRIO=1.
        if (import.meta.env.VITE_BACKEND_PROPRIO === "1") {
          supabase.functions.invoke("calculate-wsi", {
            body: {
              property_id: propData.id,
              listing: {
                owner_name: formData.name,
                owner_email: formData.email || null,
                owner_phone: formData.phone,
                purpose: formData.purpose === "rent" ? "rent" : "sell",
                property_type: effectivePropertyType(formData) || "apartment",
                cep: formData.cep || null,
                suites: parseInt(formData.suites) || 0,
                parking_spots: parseInt(formData.parking) || 0,
                area_built: parseFloat(formData.externalArea) || null,
                condominium_fee: parsePriceBRL(formData.condoFee) || null,
                iptu: parsePriceBRL(formData.iptu) || null,
                price: priceNum,
                photos: fotos,
              },
            },
          }).catch(() => {});
        }
      }
      setOutcome(!foiParaAprovacao ? "published" : equipe ? "aprovacao" : "pending");

      /* (o aviso ao Slack da outra plataforma saiu; a equipe MAFUZ recebe no WhatsApp, logo abaixo) */

      // Alerta imediato no WhatsApp da equipe (carteira de venda ou locação).
      avisarLeadSite({
        nome: formData.name,
        telefone: formData.phone,
        email: formData.email,
        finalidade: formData.purpose === "rent" ? "aluguel" : "venda",
        origem: !foiParaAprovacao ? "captação da equipe (publicada pelo painel)" : equipe ? "captação da equipe (aguardando aprovação no painel)" : "anuncie na mafuz",
        imovel: `${effectivePropertyType(formData)} em ${formData.neighborhood}, ${formData.city} · ${formData.price || "valor a combinar"} · ${fotos.length} foto(s)`,
      });

      // Anúncio criado: o rascunho da calculadora cumpriu o papel e sai da sessão
      // para não voltar num próximo anúncio.
      clearListingPrefill();
      // Anúncio enviado: o rascunho perdeu a razão de existir. Sem isto, abrir
      // "Anunciar" de novo restauraria o imóvel que acabou de ser publicado.
      clearListingDraft(user.id);
      clearListingDraft(RASCUNHO_VISITANTE);
      limparEnvioPendente();
      void apagarFotosLocais(formData.photos);
      setIsSubmitted(true);
    } catch (error) {
      if (import.meta.env.DEV) console.error("Error submitting:", error);
      setErrors({ submit: "Erro ao enviar. Por favor, tente novamente." });
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Voltou do login com o anúncio pronto: envia sozinho. Espera os papéis
   * carregarem (o mesmo envio publica direto para a equipe e manda para aprovação
   * o do proprietário), com folga, porque a leitura dos papéis começa logo
   * depois de o usuário aparecer.
   */
  const envioAutomatico = useRef(false);
  useEffect(() => {
    if (!user || authLoading || rolesLoading || !rascunhoPronto || isSubmitted || isLoading || envioAutomatico.current) return;
    if (!envioPendente()) return;
    const t = setTimeout(() => {
      if (envioAutomatico.current) return;
      envioAutomatico.current = true;
      limparEnvioPendente();
      setCurrentStep("review");
      void handleSubmit();
    }, 1500);
    return () => clearTimeout(t);
    // handleSubmit muda a cada render; o que decide é o estado abaixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, authLoading, rolesLoading, roles, rascunhoPronto, isSubmitted, isLoading]);

  // Enquanto resolve a sessão, não pisca o formulário.
  if (authLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isSubmitted) {
    return (
      <div className="min-h-screen bg-background">

        <Navbar />
        <div className="min-h-screen flex items-center justify-center px-6 relative z-10">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="max-w-md w-full text-center"
          >
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", delay: 0.2 }}
              className="w-24 h-24 rounded-full bg-gradient-to-br from-primary/30 to-primary/10 flex items-center justify-center mx-auto mb-8"
            >
              <Check className="w-12 h-12 text-primary" />
            </motion.div>
            
            <h1 className="font-display text-4xl text-foreground mb-4">
              {outcome === "published"
                ? "Imóvel publicado"
                : outcome === "aprovacao"
                  ? "Captação registrada"
                  : outcome === "analyzing"
                  ? "Imóvel em análise"
                  : "Imóvel recebido."}
            </h1>
            <p className="text-muted-foreground mb-6 leading-relaxed">
              {outcome === "published"
                ? "O imóvel já está no ar no site e aparece em Novos imóveis. A captação foi registrada na sua conta."
                : outcome === "aprovacao"
                  ? "O imóvel foi para Novos imóveis › Aprovações. Assim que a administração aprovar, ele entra no ar no site e conta como captação sua."
                  : outcome === "analyzing"
                  ? "A equipe da MAFUZ está conferindo o seu anúncio e um corretor vai falar com você pelo WhatsApp para combinar os próximos passos."
                  : "Recebemos as informações e as fotos. O anúncio passa pela aprovação da equipe MAFUZ antes de ir ao ar, e um corretor fala com você pelo WhatsApp."}
            </p>
            {fotosFalharam > 0 && (
              <p role="status" className="mb-6 text-sm text-atencao">
                {fotosFalharam === 1 ? "Uma foto não subiu." : `${fotosFalharam} fotos não subiram.`} Você pode incluir de novo pelo painel, em Imóveis.
              </p>
            )}

            <div className="flex flex-wrap justify-center gap-3">
              <Link to="/" className="inline-flex h-12 items-center gap-2 bg-foreground px-6 font-display text-[11px] uppercase tracking-[0.24em] text-background hover:bg-graphite">
                Voltar ao site
              </Link>
              <a href={linkGabi(msgAnuncio({ nome: formData.name, tipo: effectivePropertyType(formData), bairro: formData.neighborhood, cidade: formData.city, preco: formData.price }))} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center border border-foreground/30 px-6 font-display text-[11px] uppercase tracking-[0.24em] hover:border-foreground">
                Falar no WhatsApp
              </a>
            </div>
          </motion.div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      
      <Navbar />

      <section className="min-h-screen pt-28 pb-16 relative z-10">
        <div className="container px-6 lg:px-12 max-w-3xl mx-auto">
          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center mb-12"
          >
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors mb-6 group"
            >
              <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
              <span className="text-sm">Voltar</span>
            </Link>
            
            <span className="mb-4 block font-display text-[10px] uppercase tracking-[0.32em] text-muted-foreground">
              Para proprietários
            </span>
            <h1 className="font-display text-4xl font-extralight uppercase tracking-[0.05em] text-foreground md:text-5xl">
              Anuncie na {BRAND_NAME}.
            </h1>
          </motion.div>

          {/* Veio da calculadora: diz o que já foi aproveitado e dá a saída para
              quem quer anunciar outro imóvel a partir daqui. */}
          {prefill && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-8 rounded-none border border-[hsl(var(--foreground))]/30 bg-[hsl(var(--foreground))]/[0.05] px-4 py-3.5 flex flex-wrap items-center gap-3"
            >
              <div className="w-10 h-10 rounded-none bg-[hsl(var(--foreground))]/15 flex items-center justify-center shrink-0">
                <Calculator className="w-5 h-5 text-[hsl(var(--foreground))]" />
              </div>
              <div className="flex-1 min-w-[200px]">
                <p className="text-sm text-foreground">Dados da calculadora aplicados</p>
                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                  Localização, características e diferenciais já vieram preenchidos
                  {prefill.estimatedPrice ? ", junto do valor estimado" : ""}. Confira, complete
                  o que faltar e siga para as fotos.
                </p>
              </div>
              <button
                type="button"
                onClick={discardPrefill}
                className="text-[11px] uppercase tracking-wider text-muted-foreground hover:text-destructive transition-colors px-2 py-1"
              >
                Começar do zero
              </button>
            </motion.div>
          )}

          {/* Rascunho recuperado. O aviso existe para a pessoa entender por que
              os campos já estão preenchidos — restaurar em silêncio faria ela
              desconfiar do que está vendo. E dá a saída de começar limpo. */}
          {draftRestored && (
            <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-none border border-border/50 bg-secondary/30 px-5 py-4">
              <p className="text-sm text-muted-foreground">
                Recuperamos o preenchimento que você tinha começado.
              </p>
              <button
                type="button"
                onClick={() => {
                  if (user) clearListingDraft(user.id);
                  setFormData(createEmptyForm());
                  setCurrentStep("personal");
                  setDraftRestored(false);
                }}
                className="text-[11px] uppercase tracking-wider text-muted-foreground hover:text-destructive transition-colors px-2 py-1"
              >
                Começar do zero
              </button>
            </div>
          )}

          {/* Progress bar */}
          <div className="mb-12">
            <div className="flex items-center justify-between mb-4">
              {steps.map((step, index) => {
                const Icon = step.icon;
                const isActive = currentStepIndex >= index;
                const isCurrent = currentStep === step.id;

                return (
                  <motion.div
                    key={step.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.1 }}
                    className="flex flex-col items-center flex-1"
                  >
                    <motion.div
                      animate={{
                        scale: isCurrent ? 1.1 : 1,
                        backgroundColor: isActive ? "hsl(var(--primary))" : "hsl(var(--muted))",
                      }}
                      className={`w-10 h-10 rounded-full flex items-center justify-center mb-2 transition-colors ${
                        isActive ? "text-primary-foreground" : "text-muted-foreground"
                      }`}
                    >
                      {index < currentStepIndex ? (
                        <Check className="w-5 h-5" />
                      ) : (
                        <Icon className="w-5 h-5" />
                      )}
                    </motion.div>
                    <span className={`text-xs hidden sm:block ${isCurrent ? "text-primary font-medium" : "text-muted-foreground"}`}>
                      {step.label}
                    </span>
                  </motion.div>
                );
              })}
            </div>
            <div className="h-1 bg-muted rounded-full overflow-hidden">
              <motion.div
                className="h-full bg-primary rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${progress}%` }}
                transition={{ duration: 0.3 }}
              />
            </div>
          </div>

          {/* Form Steps */}
          <motion.div
            key={currentStep}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="glass-dark rounded-none p-5 md:p-8"
          >
            <AnimatePresence mode="wait">
              {/* Step 1: Personal Info */}
              {currentStep === "personal" && (
                <motion.div
                  key="personal"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="space-y-6"
                >
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-12 h-12 rounded-none bg-primary/10 flex items-center justify-center">
                      <User className="w-6 h-6 text-primary" />
                    </div>
                    <div>
                      <h2 className="font-display text-xl text-foreground">Seus Dados</h2>
                      <p className="text-sm text-muted-foreground">Informações para contato</p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm text-foreground mb-2">Nome Completo *</label>
                    <input
                      type="text"
                      name="name"
                      value={formData.name}
                      onChange={handleChange}
                      className={`w-full input-luxury rounded-none px-5 py-4 ${errors.name ? "border-destructive" : ""}`}
                      placeholder="Seu nome"
                    />
                    {errors.name && <p className="text-sm text-destructive mt-1">{errors.name}</p>}
                  </div>

                  <div>
                    <label className="block text-sm text-foreground mb-2">E-mail *</label>
                    <input
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleChange}
                      className={`w-full input-luxury rounded-none px-5 py-4 ${errors.email ? "border-destructive" : ""}`}
                      placeholder="seu@email.com"
                    />
                    {errors.email && <p className="text-sm text-destructive mt-1">{errors.email}</p>}
                  </div>

                  <div>
                    <label className="block text-sm text-foreground mb-2">Telefone *</label>
                    <input
                      type="tel"
                      name="phone"
                      inputMode="tel"
                      autoComplete="tel"
                      maxLength={PHONE_MAX_LENGTH}
                      value={formData.phone}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, phone: formatPhoneBR(e.target.value) }))
                      }
                      className={`w-full input-luxury rounded-none px-5 py-4 ${errors.phone ? "border-destructive" : ""}`}
                      placeholder={PHONE_PLACEHOLDER}
                    />
                    {errors.phone && <p className="text-sm text-destructive mt-1">{errors.phone}</p>}
                  </div>
                </motion.div>
              )}

              {/* Step 2: Property Location */}
              {currentStep === "property" && (
                <motion.div
                  key="property"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="space-y-6"
                >
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-12 h-12 rounded-none bg-primary/10 flex items-center justify-center">
                      <MapPin className="w-6 h-6 text-primary" />
                    </div>
                    <div>
                      <h2 className="font-display text-xl text-foreground">Localização</h2>
                      <p className="text-sm text-muted-foreground">Onde está seu imóvel?</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-1">
                      <label className="block text-sm text-foreground mb-2">CEP</label>
                      <div className="relative">
                        <input
                          type="text"
                          name="cep"
                          value={formData.cep}
                          onChange={handleChange}
                          onBlur={(e) => lookupCep(e.target.value)}
                          className="w-full input-luxury rounded-none px-5 py-4 pr-10"
                          placeholder="00000-000"
                          maxLength={9}
                        />
                        {cepLoading && (
                          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-primary" />
                        )}
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-sm text-foreground mb-2">Endereço *</label>
                      <input type="text" name="address" value={formData.address} onChange={handleChange} className={`w-full input-luxury rounded-none px-5 py-4 ${errors.address ? "border-destructive" : ""}`} placeholder="Rua / Avenida" />
                      {errors.address && <p className="text-sm text-destructive mt-1">{errors.address}</p>}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm text-foreground mb-2">Número *</label>
                      <input type="text" name="number" value={formData.number} onChange={handleChange} className={`w-full input-luxury rounded-none px-5 py-4 ${errors.number ? "border-destructive" : ""}`} placeholder="123" />
                      {errors.number && <p className="text-sm text-destructive mt-1">{errors.number}</p>}
                      <p className="text-[11px] text-muted-foreground mt-1">Sem número? Escreva “s/n”.</p>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-sm text-foreground mb-2">Complemento</label>
                      <input type="text" name="complement" value={formData.complement} onChange={handleChange} className="w-full input-luxury rounded-none px-5 py-4" placeholder="Apto, bloco, sala..." />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm text-foreground mb-2">Cidade *</label>
                      <input type="text" name="city" value={formData.city} onChange={handleChange} className={`w-full input-luxury rounded-none px-5 py-4 ${errors.city ? "border-destructive" : ""}`} placeholder="Nova Lima" />
                      {errors.city && <p className="text-sm text-destructive mt-1">{errors.city}</p>}
                    </div>
                    <div>
                      <label className="block text-sm text-foreground mb-2">Bairro *</label>
                      <input type="text" name="neighborhood" value={formData.neighborhood} onChange={handleChange} className={`w-full input-luxury rounded-none px-5 py-4 ${errors.neighborhood ? "border-destructive" : ""}`} placeholder="Vila da Serra" />
                      {errors.neighborhood && <p className="text-sm text-destructive mt-1">{errors.neighborhood}</p>}
                    </div>
                  </div>
                </motion.div>
              )}

              {/* Step 3: Property Details */}
              {currentStep === "details" && (
                <motion.div
                  key="details"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="space-y-6"
                >
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-12 h-12 rounded-none bg-primary/10 flex items-center justify-center">
                      <Home className="w-6 h-6 text-primary" />
                    </div>
                    <div>
                      <h2 className="font-display text-xl text-foreground">Detalhes do Imóvel</h2>
                      <p className="text-sm text-muted-foreground">Características principais</p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm text-foreground mb-2">Finalidade *</label>
                    <select name="purpose" value={formData.purpose} onChange={handleChange} className="w-full input-luxury rounded-none px-5 py-4">
                      <option value="sell">Vender</option>
                      <option value="rent">Alugar</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm text-foreground mb-2">Tipo de Imóvel *</label>
                    <select name="propertyType" value={formData.propertyType} onChange={handleChange} className={`w-full input-luxury rounded-none px-5 py-4 ${errors.propertyType ? "border-destructive" : ""}`}>
                      <option value="">Selecione o tipo</option>
                      {PROPERTY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                    {errors.propertyType && <p className="text-sm text-destructive mt-1">{errors.propertyType}</p>}
                  </div>

                  {formData.propertyType === OTHER_OPTION && (
                    <div>
                      <label className="block text-sm text-foreground mb-2">Especifique o tipo *</label>
                      <input type="text" name="propertyTypeOther" value={formData.propertyTypeOther} onChange={handleChange} maxLength={60} className={`w-full input-luxury rounded-none px-5 py-4 ${errors.propertyTypeOther ? "border-destructive" : ""}`} placeholder="Ex.: Galpão, Pousada, Marina" />
                      {errors.propertyTypeOther && <p className="text-sm text-destructive mt-1">{errors.propertyTypeOther}</p>}
                      <p className="text-[11px] text-muted-foreground mt-1">
                        O que você escrever aqui alimenta a {BRAND_AI_NAME} na busca e na recomendação.
                      </p>
                    </div>
                  )}

                  <div>
                    <label className="block text-sm text-foreground mb-2">Destinação *</label>
                    <select name="destination" value={formData.destination} onChange={handleChange} className="w-full input-luxury rounded-none px-5 py-4">
                      {DESTINATIONS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                    </select>
                  </div>

                  {formData.destination === OTHER_OPTION && (
                    <div>
                      <label className="block text-sm text-foreground mb-2">Especifique a destinação *</label>
                      <input type="text" name="destinationOther" value={formData.destinationOther} onChange={handleChange} maxLength={60} className={`w-full input-luxury rounded-none px-5 py-4 ${errors.destinationOther ? "border-destructive" : ""}`} placeholder="Ex.: Institucional, Misto com hotelaria" />
                      {errors.destinationOther && <p className="text-sm text-destructive mt-1">{errors.destinationOther}</p>}
                      <p className="text-[11px] text-muted-foreground mt-1">
                        O que você escrever aqui alimenta a {BRAND_AI_NAME} na busca e na recomendação.
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm text-foreground mb-2">Valor *</label>
                      <input type="text" inputMode="numeric" name="price" value={formData.price} onChange={e => setMasked("price", formatCurrencyInput(e.target.value))} className={`w-full input-luxury rounded-none px-5 py-4 ${errors.price ? "border-destructive" : ""}`} placeholder="R$ 1.500.000,00" />
                      {errors.price && <p className="text-sm text-destructive mt-1">{errors.price}</p>}
                      {prefill?.estimatedPrice ? (
                        <p className="text-[11px] text-muted-foreground mt-1.5">
                          Estimativa da calculadora: {formatPriceBRL(prefill.estimatedPrice)} — o valor de
                          anúncio é seu, ajuste à vontade.
                        </p>
                      ) : null}
                    </div>
                    <div>
                      <label className="block text-sm text-foreground mb-2">Condomínio{requiredMark(exigido.condoFee)}</label>
                      <input type="text" inputMode="numeric" name="condoFee" value={formData.condoFee} onChange={e => setMasked("condoFee", formatCurrencyInput(e.target.value))} className="w-full input-luxury rounded-none px-5 py-4" placeholder="R$ 1.200,00" />
                    </div>
                    <div>
                      <label className="block text-sm text-foreground mb-2">IPTU *</label>
                      <input type="text" inputMode="numeric" name="iptu" value={formData.iptu} onChange={e => setMasked("iptu", formatCurrencyInput(e.target.value))} className="w-full input-luxury rounded-none px-5 py-4" placeholder="R$ 350,00" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm text-foreground mb-2">Área Interna (m²) *</label>
                      <div className="relative">
                        <input type="text" inputMode="decimal" name="area" value={formData.area} onChange={e => setMasked("area", formatAreaInput(e.target.value))} className={`w-full input-luxury rounded-none px-5 py-4 pr-12 ${errors.area ? "border-destructive" : ""}`} placeholder="150,00" />
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted-foreground pointer-events-none">m²</span>
                      </div>
                      {errors.area && <p className="text-sm text-destructive mt-1">{errors.area}</p>}
                    </div>
                    <div>
                      <label className="block text-sm text-foreground mb-2">Área Externa (m²)</label>
                      <div className="relative">
                        <input type="text" inputMode="decimal" name="externalArea" value={formData.externalArea} onChange={e => setMasked("externalArea", formatAreaInput(e.target.value))} className="w-full input-luxury rounded-none px-5 py-4 pr-12" placeholder="80,00" />
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted-foreground pointer-events-none">m²</span>
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm text-foreground mb-2">
                        Área do Lote ({AREA_UNIT_LABEL[formData.lotAreaUnit]}){requiredMark(exigido.lotArea)}
                      </label>
                      <div className="flex gap-2">
                        <input type="text" inputMode="decimal" name="lotArea" value={formData.lotArea} onChange={e => setMasked("lotArea", formatAreaInput(e.target.value))} className="w-full input-luxury rounded-none px-5 py-4" placeholder={formData.lotAreaUnit === "ha" ? "12,50" : "360,00"} />
                        {/* Fazenda, haras e sítio se medem em hectare. Sem esta
                            troca, 40 ha viravam "400000" digitados à mão — e um
                            zero a mais ou a menos passava despercebido. */}
                        <select
                          name="lotAreaUnit"
                          value={formData.lotAreaUnit}
                          onChange={handleChange}
                          aria-label="Unidade da área do lote"
                          className="input-luxury rounded-none px-3 py-4 shrink-0"
                        >
                          <option value="m2">m²</option>
                          <option value="ha">ha</option>
                        </select>
                      </div>
                      {formData.lotAreaUnit === "ha" && parseArea(formData.lotArea) !== null && (
                        <p className="text-[11px] text-muted-foreground mt-1">
                          Equivale a {(areaToM2(formData.lotArea, "ha") ?? 0).toLocaleString("pt-BR")} m².
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                    <div>
                      <label className="block text-sm text-foreground mb-2">Andar{requiredMark(exigido.floor)}</label>
                      {/* Era campo livre e aceitou "21213123". Vira select como
                          os vizinhos da linha, terminando em 99+ — o prédio mais
                          alto do Brasil tem 81 andares. */}
                      <select name="floor" value={formData.floor} onChange={handleChange} className="w-full input-luxury rounded-none px-5 py-4">
                        <option value="">—</option>
                        {FLOOR_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm text-foreground mb-2">Quartos{requiredMark(exigido.rooms)}</label>
                      <select name="bedrooms" value={formData.bedrooms} onChange={handleChange} className={`w-full input-luxury rounded-none px-5 py-4 ${errors.bedrooms ? "border-destructive" : ""}`}>
                        <option value="">—</option>
                        {[1,2,3,4,5,"6+"].map(n => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm text-foreground mb-2">Suítes *</label>
                      <select name="suites" value={formData.suites} onChange={handleChange} className="w-full input-luxury rounded-none px-5 py-4">
                        <option value="">—</option>
                        {[0,1,2,3,4,5,"6+"].map(n => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm text-foreground mb-2">Banheiros{requiredMark(exigido.rooms)}</label>
                      <select name="bathrooms" value={formData.bathrooms} onChange={handleChange} className={`w-full input-luxury rounded-none px-5 py-4 ${errors.bathrooms ? "border-destructive" : ""}`}>
                        <option value="">—</option>
                        {[1,2,3,4,5,"6+"].map(n => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm text-foreground mb-2">Vagas *</label>
                      <select name="parking" value={formData.parking} onChange={handleChange} className="w-full input-luxury rounded-none px-5 py-4">
                        <option value="">—</option>
                        {[0,1,2,3,4,"5+"].map(n => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
                    {([
                      { name: "acceptsExchange", label: "Aceito imóvel" },
                      { name: "acceptsFinancing", label: "Aceita financiamento" },
                      { name: "occupied", label: "Ocupado" },
                    ] as const).map(opt => (
                      <label key={opt.name} className="flex items-center gap-3 px-4 py-3 rounded-none border border-border/40 bg-card/30 cursor-pointer hover:border-primary/30 transition-colors">
                        <input type="checkbox" name={opt.name} checked={formData[opt.name]} onChange={handleChange} className="w-4 h-4 accent-primary" />
                        <span className="text-sm text-foreground">{opt.label}</span>
                      </label>
                    ))}
                  </div>

                  <div>
                    <div className="flex items-baseline justify-between mb-2">
                      <label className="block text-sm text-foreground">Descrição *</label>
                      {/* Era ilimitada, e o teste de mesa colou parágrafos de
                          teclado. A descrição é lida pela IA em toda consulta
                          sobre o imóvel: texto sem fim é custo por token
                          repetido, e nenhuma ficha exibe tudo isso. */}
                      <span className={`text-[11px] tabular-nums ${
                        formData.description.length >= DESCRIPTION_MAX
                          ? "text-destructive"
                          : formData.description.trim().length < DESCRIPTION_MIN
                          ? "text-muted-foreground"
                          : "text-muted-foreground"
                      }`}>
                        {formData.description.length}/{DESCRIPTION_MAX}
                      </span>
                    </div>
                    <textarea
                      name="description"
                      value={formData.description}
                      onChange={e => setMasked("description", clampDescription(e.target.value))}
                      maxLength={DESCRIPTION_MAX}
                      rows={4}
                      className={`w-full input-luxury rounded-none px-5 py-4 ${errors.description ? "border-destructive" : ""}`}
                      placeholder="Conte mais sobre seu imóvel..."
                    />
                    {errors.description
                      ? <p className="text-sm text-destructive mt-1">{errors.description}</p>
                      : <p className="text-[11px] text-muted-foreground mt-1">Mínimo de {DESCRIPTION_MIN} caracteres.</p>}
                  </div>
                </motion.div>
              )}

              {/* Step 4: Differentials */}
              {currentStep === "differentials" && (
                <motion.div
                  key="differentials"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="space-y-6"
                >
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-12 h-12 rounded-none bg-primary/10 flex items-center justify-center">
                      <Sparkles className="w-6 h-6 text-primary" />
                    </div>
                    <div>
                      <h2 className="font-display text-xl text-foreground">Diferenciais do imóvel</h2>
                      <p className="text-sm text-muted-foreground">Selecione tudo que valoriza o seu anúncio</p>
                    </div>
                  </div>

                  <div className="rounded-none border border-[hsl(var(--foreground))]/25 bg-[hsl(var(--foreground))]/[0.04] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm text-foreground">
                        <span className="font-semibold">{formData.amenities.length}</span> diferenciais selecionados
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Os diferenciais aparecem na ficha do imóvel e ajudam o cliente certo a encontrar o seu anúncio.
                      </p>
                    </div>
                    {formData.amenities.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setFormData((prev) => ({ ...prev, amenities: [] }))}
                        className="text-[11px] uppercase tracking-wider text-muted-foreground hover:text-destructive transition-colors"
                      >
                        Limpar
                      </button>
                    )}
                  </div>

                  {(Object.keys(AMENITY_CATEGORY_LABEL) as Array<keyof typeof AMENITY_CATEGORY_LABEL>).map((cat) => {
                    const items = AMENITY_OPTIONS.filter((a) => a.category === cat);
                    if (items.length === 0) return null;
                    return (
                      <div key={cat}>
                        <h3 className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground mb-3">
                          {AMENITY_CATEGORY_LABEL[cat]}
                        </h3>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {items.map((opt) => {
                            const Icon = opt.icon;
                            const active = formData.amenities.includes(opt.id);
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => toggleAmenity(opt.id)}
                                className={`flex items-center gap-2 px-3 py-2.5 rounded-none border text-left transition-all ${
                                  active
                                    ? "border-primary bg-primary/10 text-foreground"
                                    : "border-border/40 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                                }`}
                              >
                                <Icon className={`w-4 h-4 shrink-0 ${active ? "text-primary" : ""}`} />
                                <span className="text-xs truncate">{opt.label}</span>
                                {active && <Check className="w-3 h-3 ml-auto text-primary shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </motion.div>
              )}

              {/* Step 5: Photos */}
              {currentStep === "photos" && (
                <motion.div
                  key="photos"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="space-y-6"
                >
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-12 h-12 rounded-none bg-primary/10 flex items-center justify-center">
                      <Camera className="w-6 h-6 text-primary" />
                    </div>
                    <div>
                      <h2 className="font-display text-xl text-foreground">Fotos do Imóvel</h2>
                      <p className="text-sm text-muted-foreground">Adicione fotos para valorizar seu anúncio</p>
                    </div>
                  </div>

                  <PhotoUpload
                    adiarEnvio
                    photos={formData.photos}
                    onPhotosChange={(photos) => setFormData((prev) => ({ ...prev, photos }))}
                    maxPhotos={MAX_PHOTOS}
                  />
                </motion.div>
              )}

              {/* Step 7: Review */}
              {currentStep === "review" && (
                <motion.div
                  key="review"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="space-y-6"
                >
                  <div className="flex items-center gap-3 mb-6">
                    <div className="w-12 h-12 rounded-none bg-primary/10 flex items-center justify-center">
                      <Check className="w-6 h-6 text-primary" />
                    </div>
                    <div>
                      <h2 className="font-display text-xl text-foreground">Revisão</h2>
                      <p className="text-sm text-muted-foreground">Confirme as informações</p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="bg-muted/20 rounded-none p-4">
                      <h3 className="text-sm font-medium text-primary mb-2">Dados Pessoais</h3>
                      <p className="text-foreground">{formData.name}</p>
                      <p className="text-muted-foreground text-sm">{formData.email} • {formData.phone}</p>
                    </div>

                    <div className="bg-muted/20 rounded-none p-4">
                      <h3 className="text-sm font-medium text-primary mb-2">Localização</h3>
                      <p className="text-foreground">{formData.address}</p>
                      <p className="text-muted-foreground text-sm">{formData.neighborhood}, {formData.city}</p>
                    </div>

                    <div className="bg-muted/20 rounded-none p-4">
                      <h3 className="text-sm font-medium text-primary mb-2">Detalhes do Imóvel</h3>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        {/* O resumo mostra o tipo ESCRITO quando a escolha foi
                            "Outros" — exibir a palavra "Outros" na revisão é
                            pedir conferência de um dado que não é o do anúncio. */}
                        <p><span className="text-muted-foreground">Tipo:</span> <span className="text-foreground capitalize">{effectivePropertyType(formData)}</span></p>
                        <p><span className="text-muted-foreground">Quartos:</span> <span className="text-foreground">{formData.bedrooms}</span></p>
                        <p><span className="text-muted-foreground">Banheiros:</span> <span className="text-foreground">{formData.bathrooms}</span></p>
                        <p><span className="text-muted-foreground">Área:</span> <span className="text-foreground">{formData.area} m²</span></p>
                        <p className="col-span-2"><span className="text-muted-foreground">Preço:</span> <span className="text-foreground">{formData.price}</span></p>
                      </div>
                    </div>

                    {formData.amenities.length > 0 && (
                      <div className="bg-muted/20 rounded-none p-4">
                        <h3 className="text-sm font-medium text-primary mb-2">
                          Diferenciais ({formData.amenities.length})
                        </h3>
                        <div className="flex flex-wrap gap-1.5">
                          {formData.amenities.map((id) => (
                            <span
                              key={id}
                              className="text-[11px] px-2 py-1 rounded-full bg-primary/10 text-primary border border-primary/20"
                            >
                              {getAmenityLabel(id)}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                                      </div>

                  <PublicationChecklist
                    data={{
                      hasPhotos: formData.photos.length > 0,
                      photoCount: formData.photos.length,
                      hasDescription: (formData.description || "").trim().length >= 50,
                      hasAddress: !!formData.address && !!formData.neighborhood,
                      hasCondoFee: !!formData.condoFee && !!formData.iptu,
                      hasPrice: !!formData.price,
                      hasArea: !!formData.area,
                      hasAmenities: formData.amenities.length >= 3,
                    }}
                  />

                  {/* Documentação opcional — só visível para usuário logado (anônimo vai pra pending_listings) */}
                  {user && (
                    <div className="rounded-none p-5 border border-[hsl(var(--foreground))]/30 bg-[hsl(var(--foreground))]/[0.04]">
                      <div className="flex items-start gap-3 mb-3">
                        <div className="w-10 h-10 rounded-none bg-[hsl(var(--foreground))]/15 flex items-center justify-center shrink-0">
                          <ShieldCheck className="w-5 h-5 text-[hsl(var(--foreground))]" />
                        </div>
                        <div>
                          <h3 className="font-display text-base text-foreground">Documentação opcional</h3>
                          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                            Você pode anexar conta de luz ou IPTU recente agora para agilizar a análise.
                            Caso prefira, complemente a documentação pelo painel depois do cadastro.
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2">
                        {formData.verifiedDocs.map((d, i) => (
                          <div key={i} className="flex items-center gap-3 px-3 py-2 rounded-none bg-background/60 border border-border/40">
                            <FileUp className="w-3.5 h-3.5 text-[hsl(var(--foreground))]" />
                            <span className="flex-1 text-xs text-foreground truncate">{d.name}</span>
                            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                              {d.type === "energy" ? "Conta de luz" : "IPTU"}
                            </span>
                            <button
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, verifiedDocs: prev.verifiedDocs.filter((_, idx) => idx !== i) }))}
                              className="p-2.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                              aria-label="Remover documento"
                            >
                              <XIcon className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-2 mt-3">
                        {(["energy", "iptu"] as const).map((kind) => (
                          <label
                            key={kind}
                            className="cursor-pointer flex items-center justify-center gap-2 px-3 py-2.5 rounded-none border border-dashed border-[hsl(var(--foreground))]/40 text-xs text-foreground hover:bg-[hsl(var(--foreground))]/[0.06] transition-colors"
                          >
                            <FileUp className="w-3.5 h-3.5 text-[hsl(var(--foreground))]" />
                            {kind === "energy" ? "Anexar conta de luz" : "Anexar IPTU"}
                            <input
                              type="file"
                              accept="image/*,.pdf"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                setFormData(prev => ({
                                  ...prev,
                                  verifiedDocs: [...prev.verifiedDocs, { name: file.name, file, type: kind }],
                                }));
                                e.target.value = "";
                              }}
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  {errors.submit && (
                    <p className="text-sm text-destructive text-center">{errors.submit}</p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Navigation Buttons */}
            <div className="flex items-center justify-between mt-8 pt-6 border-t border-border/30">
              <button
                onClick={prevStep}
                disabled={currentStepIndex === 0}
                className="flex items-center gap-2 text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Voltar</span>
              </button>

              {currentStep === "review" ? (
                <div className="flex flex-col items-end gap-2">
                <motion.button
                  onClick={handleSubmit}
                  disabled={isLoading}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className="bg-foreground text-background hover:bg-graphite rounded-none px-8 disabled:opacity-50"
                >
                  {isLoading ? "Enviando..." : user ? "Enviar anúncio" : "Entrar e enviar anúncio"}
                </motion.button>
                {!user && (
                  <p className="max-w-xs text-right text-xs text-muted-foreground">
                    Tudo pronto. Entre ou crie sua conta e o anúncio é enviado na hora, com as fotos.
                  </p>
                )}
                </div>
              ) : (
                <motion.button
                  onClick={nextStep}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className="bg-foreground text-background hover:bg-graphite rounded-none px-8 flex items-center gap-2"
                >
                  <span>Continuar</span>
                  <ArrowRight className="w-4 h-4" />
                </motion.button>
              )}
            </div>
          </motion.div>
        </div>
      </section>
    </div>
  );
};

export default ListPropertyPage;
