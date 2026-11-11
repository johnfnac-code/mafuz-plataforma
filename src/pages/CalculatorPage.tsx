import { useMemo, useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Calculator, Sparkles, ArrowRight, ArrowLeft, MapPin, Bed, Bath, Maximize, Car,
  TrendingUp, Building2, Home, ChevronDown, Check, Layers, Loader2, Store, LandPlot,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { valuateProperty, formatBRL, type ValuationInput, type ValuationResult, type AreaBaseline } from "@/lib/propertyValuation";
import { fetchAreaBaseline } from "@/lib/dbProperty";
import { lookupCep, maskCep, onlyDigits } from "@/lib/cep";
import { AMENITY_OPTIONS, AMENITY_CATEGORY_LABEL } from "@/data/amenities";
import { BRAND_NAME } from "@/lib/brand";
import { buildListingPrefill, saveListingPrefill } from "@/lib/listingPrefill";
import ValuationLead from "@/components/ValuationLead";
import {
  formatYear,
  parseYear,
  isValidYear,
  clampYear,
  YEAR_DIGITS,
  yearErrorMessage,
} from "@/lib/yearBuilt";
import {
  formatAreaInput,
  parseArea,
  clampArea,
  isValidArea,
  areaSliderMax,
  areaSliderStep,
  AREA_ERROR_MESSAGE,
  AREA_MAX_DIGITS,
  AREA_SLIDER_MIN,
} from "@/lib/propertyArea";

type Step = "tipo" | "dimensoes" | "composicao" | "diferenciais" | "result";

const stepsMeta: { id: Step; label: string; icon: React.ElementType }[] = [
  { id: "tipo",          label: "Tipo & Local",  icon: MapPin },
  { id: "dimensoes",     label: "Dimensões",     icon: Maximize },
  { id: "composicao",    label: "Composição",    icon: Bed },
  { id: "diferenciais",  label: "Diferenciais",  icon: Sparkles },
  { id: "result",        label: "Resultado",     icon: TrendingUp },
];

const TYPES = [
  { id: "apartment",  label: "Apartamento",   icon: Building2 },
  { id: "house",      label: "Casa",          icon: Home },
  { id: "penthouse",  label: "Cobertura",     icon: TrendingUp },
  { id: "commercial", label: "Comercial",     icon: Building2 },
  { id: "store",      label: "Loja",          icon: Store },
  { id: "land",       label: "Lote/Terreno",  icon: LandPlot },
] as const;

/**
 * Tipos sem cômodo para contar. Num lote, "3 quartos / 1 suíte" não é só um
 * campo inútil na tela: o motor soma +7% por essa composição, e a estimativa
 * do terreno sairia inflada por quartos que não existem.
 */
const TYPES_WITHOUT_ROOMS = new Set(["land"]);

const CONDITIONS = [
  { id: "new",               label: "Novo / Recém-reformado" },
  { id: "good",              label: "Bom estado" },
  { id: "needs_renovation",  label: "Precisa de reforma" },
] as const;

const CalculatorPage = () => {
  const [params] = useSearchParams();
  const [step, setStep] = useState<Step>("tipo");
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [form, setForm] = useState<ValuationInput>({
    propertyType: params.get("type") || "apartment",
    neighborhood: params.get("location") || "",
    city: params.get("city") || "",
    state: params.get("state") || "",
    cep: "",
    street: "",
    number: "",
    // Vem da query string (link compartilhado); prende na faixa aceita em vez
    // de virar 0, negativo ou um número que estoura a régua.
    area: clampArea(Number(params.get("area")) || 120),
    bedrooms: Number(params.get("bedrooms")) || 3,
    suites: Number(params.get("suites")) || 1,
    bathrooms: Number(params.get("bathrooms")) || 2,
    parking: Number(params.get("parking")) || 2,
    yearBuilt: clampYear(params.get("year") ?? "") ?? 2015,
    amenitiesCount: 0,
    condition: "good",
  });
  // Texto cru do ano: o input precisa aceitar digitação parcial ("20") sem que
  // isso chegue ao cálculo como se fosse um ano.
  const [yearInput, setYearInput] = useState(() =>
    formatYear(clampYear(params.get("year") ?? "") ?? 2015),
  );
  // Mesma ideia para a área: o campo aceita ficar vazio enquanto se apaga para
  // digitar outro número, sem que o cálculo veja 0 no meio do caminho.
  const [areaInput, setAreaInput] = useState(() =>
    String(clampArea(Number(params.get("area")) || 120)),
  );
  const [cepLoading, setCepLoading] = useState(false);
  const [cepNotFound, setCepNotFound] = useState(false);

  // Auto-preenche estado/cidade/bairro/rua a partir do CEP (ViaCEP).
  const handleCepChange = async (raw: string) => {
    const masked = maskCep(raw);
    setForm((prev) => ({ ...prev, cep: masked }));
    setCepNotFound(false);
    if (onlyDigits(masked).length !== 8) return;
    setCepLoading(true);
    const res = await lookupCep(masked);
    setCepLoading(false);
    if (!res) {
      setCepNotFound(true);
      return;
    }
    setForm((prev) => ({
      ...prev,
      state: res.state || prev.state,
      city: res.city || prev.city,
      neighborhood: res.neighborhood || prev.neighborhood,
      street: res.street || prev.street,
    }));
  };

  // Baseline R$/m² apurado no banco (mediana por bairro-na-cidade → cidade).
  // É a fonte primária do preço; quando não há amostra suficiente, fica null e
  // o motor cai no baseline estático. Recalcula ao chegar no resultado.
  const [dbBaseline, setDbBaseline] = useState<AreaBaseline | null>(null);
  useEffect(() => {
    if (step !== "result" || !form.neighborhood.trim()) {
      setDbBaseline(null);
      return;
    }
    let cancelled = false;
    setDbBaseline(null);
    (async () => {
      const b = await fetchAreaBaseline(form.city || "", form.neighborhood);
      if (!cancelled) setDbBaseline(b);
    })();
    return () => { cancelled = true; };
  }, [step, form.neighborhood, form.city]);

  const result: ValuationResult | null = useMemo(() => {
    if (step !== "result") return null;
    return valuateProperty({ ...form, amenitiesCount: selectedAmenities.length }, dbBaseline);
  }, [step, form, selectedAmenities.length, dbBaseline]);

  const update = <K extends keyof ValuationInput>(k: K, v: ValuationInput[K]) =>
    setForm((prev) => ({ ...prev, [k]: v }));

  const toggleAmenity = (id: string) =>
    setSelectedAmenities((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );

  /**
   * Troca de tipo zerando o que deixou de fazer sentido. Escolher Lote/Terreno
   * mantendo os 3 quartos e 2 vagas do padrão não é só tela estranha: o motor
   * cobra prêmio por quarto, suíte e vaga, e o terreno sairia avaliado com um
   * adicional de dois dígitos por cômodos que não existem.
   */
  const selectType = (id: string) =>
    setForm((prev) =>
      TYPES_WITHOUT_ROOMS.has(id)
        ? { ...prev, propertyType: id, bedrooms: 0, suites: 0, bathrooms: 0, parking: 0 }
        : { ...prev, propertyType: id },
    );

  const currentIdx = stepsMeta.findIndex((s) => s.id === step);
  const progress = ((currentIdx + 1) / stepsMeta.length) * 100;

  /** Fim da régua: cresce com o tipo escolhido e com a área digitada. */
  const sliderMax = areaSliderMax(form.area, form.propertyType);

  /** Lote não tem quarto nem banheiro — ver TYPES_WITHOUT_ROOMS. */
  const hasRooms = !TYPES_WITHOUT_ROOMS.has(form.propertyType);

  const canAdvance = (() => {
    if (step === "tipo")
      return !!form.propertyType && (form.city || "").trim().length > 1 && form.neighborhood.trim().length > 1;
    if (step === "dimensoes") return isValidArea(parseArea(areaInput));
    return true;
  })();

  const next = () => {
    const i = stepsMeta.findIndex((s) => s.id === step);
    if (i < stepsMeta.length - 1) setStep(stepsMeta[i + 1].id);
  };
  const prev = () => {
    const i = stepsMeta.findIndex((s) => s.id === step);
    if (i > 0) setStep(stepsMeta[i - 1].id);
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <section className="pt-28 md:pt-36 pb-12 md:pb-20">
        <div className="max-w-3xl mx-auto px-4 md:px-6">
          {/* Hero */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="text-center mb-10 md:mb-12"
          >
            <div className="mb-4 font-display text-[10px] uppercase tracking-[0.32em] text-muted-foreground">
              Avaliação instantânea
            </div>
            <h1 className="font-display text-4xl font-extralight uppercase tracking-[0.05em] text-foreground md:text-5xl">
              Quanto vale o seu imóvel?
            </h1>
          </motion.div>

          {/* Progress */}
          <div className="mb-8">
            <div className="flex items-center justify-between mb-3">
              {stepsMeta.map((s, i) => {
                const Icon = s.icon;
                const active = currentIdx >= i;
                const current = step === s.id;
                return (
                  <div key={s.id} className="flex flex-col items-center flex-1">
                    <motion.div
                      animate={{
                        scale: current ? 1.1 : 1,
                        backgroundColor: active ? "hsl(var(--primary))" : "hsl(var(--muted))",
                      }}
                      className={`w-9 h-9 flex items-center justify-center mb-1.5 transition-colors ${
                        active ? "text-primary-foreground" : "text-muted-foreground"
                      }`}
                    >
                      {i < currentIdx ? <Check className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                    </motion.div>
                    <span className={`text-[10px] hidden sm:block ${current ? "text-primary font-medium" : "text-muted-foreground"}`}>
                      {s.label}
                    </span>
                  </div>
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

          <AnimatePresence mode="wait">
            {step === "tipo" && (
              <motion.div
                key="tipo"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="rounded-none border border-border/40 bg-card/60 backdrop-blur-xl p-6 md:p-10 space-y-7"
              >
                <div>
                  <label className="text-xs uppercase tracking-widest text-muted-foreground font-medium mb-3 block">
                    Tipo de imóvel
                  </label>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                    {TYPES.map((t) => {
                      const Icon = t.icon;
                      const active = form.propertyType === t.id;
                      return (
                        <button
                          key={t.id}
                          onClick={() => selectType(t.id)}
                          className={`flex flex-col items-center justify-center gap-1.5 py-3.5 rounded-none border transition-all ${
                            active
                              ? "border-foreground bg-foreground/5 text-foreground"
                              : "border-border/40 text-muted-foreground hover:border-foreground/30"
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span className="text-xs font-medium">{t.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="text-xs uppercase tracking-widest text-muted-foreground font-medium mb-3 block">
                    Localização exata
                  </label>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* CEP — auto-preenche os demais campos */}
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5 block">CEP</span>
                      <div className="relative">
                        <Input
                          inputMode="numeric"
                          value={form.cep || ""}
                          onChange={(e) => handleCepChange(e.target.value)}
                          placeholder="00000-000"
                          className="h-11 rounded-none pr-9"
                        />
                        {cepLoading && (
                          <Loader2 className="w-4 h-4 animate-spin text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2" />
                        )}
                      </div>
                      {cepNotFound && <p className="text-[10px] text-amber-600 mt-1">CEP não encontrado — preencha manualmente.</p>}
                    </div>

                    {/* Estado */}
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5 block">Estado (UF)</span>
                      <Input
                        value={form.state || ""}
                        onChange={(e) => update("state", e.target.value.toUpperCase().slice(0, 2))}
                        placeholder="MG"
                        className="h-11 rounded-none"
                      />
                    </div>

                    {/* Cidade */}
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5 block">Cidade</span>
                      <Input
                        value={form.city || ""}
                        onChange={(e) => update("city", e.target.value)}
                        placeholder="Belo Horizonte"
                        className="h-11 rounded-none"
                      />
                    </div>

                    {/* Bairro */}
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5 block">Bairro</span>
                      <Input
                        value={form.neighborhood}
                        onChange={(e) => update("neighborhood", e.target.value)}
                        placeholder="Vila da Serra"
                        className="h-11 rounded-none"
                      />
                    </div>

                    {/* Rua + Número */}
                    <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <span className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5 block">Rua</span>
                        <Input
                          value={form.street || ""}
                          onChange={(e) => update("street", e.target.value)}
                          placeholder="Av. Professor Mário Werneck"
                          className="h-11 rounded-none"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5 block">Número</span>
                        <Input
                          value={form.number || ""}
                          onChange={(e) => update("number", e.target.value)}
                          placeholder="1234"
                          className="h-11 rounded-none"
                        />
                      </div>
                    </div>
                  </div>

                  <p className="text-[10px] text-muted-foreground/70 mt-2 flex items-center gap-1.5">
                    <MapPin className="w-3 h-3" /> Digite o CEP para preencher estado, cidade, bairro e rua automaticamente.
                  </p>
                </div>
              </motion.div>
            )}

            {step === "dimensoes" && (
              <motion.div
                key="dimensoes"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="rounded-none border border-border/40 bg-card/60 backdrop-blur-xl p-6 md:p-10 space-y-7"
              >
                <div>
                  <div className="flex items-center justify-between gap-4 mb-2">
                    <label htmlFor="calc-area" className="text-xs uppercase tracking-widest text-muted-foreground font-medium">
                      Área (m²)
                    </label>
                    {/* O número virou campo. O slider sozinho parava em 1500 e
                        dava a entender que a calculadora não avalia acima
                        disso — o cálculo é preço/m² × área e não tem esse
                        teto; era limite do controle, não da conta. */}
                    <Input
                      id="calc-area"
                      // type="text": em input numérico o navegador ignora o
                      // maxLength (mesma razão do campo de ano).
                      type="text"
                      inputMode="numeric"
                      maxLength={AREA_MAX_DIGITS}
                      value={areaInput}
                      onChange={(e) => {
                        const digits = formatAreaInput(e.target.value);
                        setAreaInput(digits);
                        const n = parseArea(digits);
                        if (n !== null) update("area", n);
                      }}
                      onBlur={() => {
                        // Sair do campo com ele vazio ou fora da faixa devolve
                        // um número utilizável, em vez de deixar o passo travado.
                        const n = parseArea(areaInput);
                        const final = clampArea(n ?? form.area);
                        setAreaInput(String(final));
                        update("area", final);
                      }}
                      className="h-9 w-28 rounded-none text-right text-sm font-semibold tabular-nums"
                    />
                  </div>
                  <Slider
                    value={[Math.min(form.area, sliderMax)]}
                    min={AREA_SLIDER_MIN}
                    max={sliderMax}
                    step={areaSliderStep(sliderMax)}
                    onValueChange={(v) => {
                      update("area", v[0]);
                      setAreaInput(String(v[0]));
                    }}
                  />
                  <div className="flex items-center justify-between mt-1.5">
                    <span className="text-[10px] text-muted-foreground tabular-nums">{AREA_SLIDER_MIN} m²</span>
                    <span className="text-[10px] text-muted-foreground tabular-nums">
                      {sliderMax.toLocaleString("pt-BR")} m²
                    </span>
                  </div>
                  {!isValidArea(parseArea(areaInput)) && (
                    <p className="text-[10px] text-amber-700 mt-1 italic">{AREA_ERROR_MESSAGE}</p>
                  )}
                </div>

                <div className="grid md:grid-cols-2 gap-5">
                  <div>
                    <label className="text-xs uppercase tracking-widest text-muted-foreground font-medium mb-2 block">Ano de construção</label>
                    <Input
                      // type="text": em input numérico o maxLength é ignorado
                      // pelo navegador, que foi como "123213123213123116" entrou.
                      type="text"
                      inputMode="numeric"
                      maxLength={YEAR_DIGITS}
                      value={yearInput}
                      onChange={(e) => {
                        const digits = formatYear(e.target.value);
                        setYearInput(digits);
                        // Só vira número no cálculo quando os 4 dígitos estão
                        // completos; parcial ("20") viraria idade de 2006 anos.
                        update("yearBuilt", parseYear(digits));
                      }}
                      placeholder="2015"
                      className="h-11 rounded-none"
                    />
                    {yearInput !== "" && !isValidYear(yearInput) && (
                      <p className="text-[10px] text-amber-700 mt-1 italic">{yearErrorMessage()}</p>
                    )}
                  </div>
                  <div>
                    <label className="text-xs uppercase tracking-widest text-muted-foreground font-medium mb-2 block">Condição</label>
                    <div className="space-y-1.5">
                      {CONDITIONS.map((c) => (
                        <button
                          key={c.id}
                          onClick={() => update("condition", c.id)}
                          className={`w-full text-left text-sm px-3.5 py-2.5 rounded-none border transition-all ${
                            form.condition === c.id
                              ? "border-foreground bg-foreground/5 text-foreground"
                              : "border-border/40 text-muted-foreground hover:border-foreground/30"
                          }`}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {step === "composicao" && (
              <motion.div
                key="composicao"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="rounded-none border border-border/40 bg-card/60 backdrop-blur-xl p-6 md:p-10"
              >
                {!hasRooms ? (
                  <p className="text-xs text-muted-foreground">
                    Lote/terreno é avaliado por área e localização — não há cômodos nem vagas a
                    informar. Siga para os diferenciais.
                  </p>
                ) : (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {([
                    { key: "bedrooms",  label: "Quartos",   icon: Bed },
                    { key: "suites",    label: "Suítes",    icon: Bath },
                    { key: "bathrooms", label: "Banheiros", icon: Bath },
                    { key: "parking",   label: "Vagas",     icon: Car },
                  ] as const).map((f) => {
                    const Icon = f.icon;
                    const val = form[f.key] as number;
                    return (
                      <div key={f.key} className="rounded-none border border-border/40 bg-secondary/20 p-3 flex items-center gap-3">
                        <Icon className="w-4 h-4 text-muted-foreground shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{f.label}</div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => update(f.key, Math.max(0, val - 1))}
                              className="w-9 h-9 rounded-md border border-border/50 text-foreground text-sm leading-none touch-manipulation"
                            >−</button>
                            <span className="text-sm font-semibold text-foreground tabular-nums w-5 text-center">{val}</span>
                            <button
                              onClick={() => update(f.key, val + 1)}
                              className="w-9 h-9 rounded-md border border-border/50 text-foreground text-sm leading-none touch-manipulation"
                            >+</button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                )}
              </motion.div>
            )}

            {step === "diferenciais" && (
              <motion.div
                key="diferenciais"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="rounded-none border border-border/40 bg-card/60 backdrop-blur-xl p-6 md:p-10 space-y-6"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-none bg-primary/10 flex items-center justify-center">
                    <Layers className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg text-foreground">Diferenciais</h2>
                    <p className="text-[11px] text-muted-foreground">
                      Selecione tudo que o imóvel tem — impacta diretamente na estimativa.
                    </p>
                  </div>
                  <span className="ml-auto text-sm font-semibold text-foreground tabular-nums">
                    {selectedAmenities.length}
                  </span>
                </div>

                {(Object.keys(AMENITY_CATEGORY_LABEL) as Array<keyof typeof AMENITY_CATEGORY_LABEL>).map((cat) => {
                  const items = AMENITY_OPTIONS.filter((a) => a.category === cat);
                  if (items.length === 0) return null;
                  return (
                    <div key={cat}>
                      <h3 className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground mb-2.5">
                        {AMENITY_CATEGORY_LABEL[cat]}
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {items.map((opt) => {
                          const Icon = opt.icon;
                          const active = selectedAmenities.includes(opt.id);
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => toggleAmenity(opt.id)}
                              className={`flex items-center gap-2 px-3 py-2 rounded-none border text-left transition-all ${
                                active
                                  ? "border-primary bg-primary/10 text-foreground"
                                  : "border-border/40 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                              }`}
                            >
                              <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? "text-primary" : ""}`} />
                              <span className="text-[11px] truncate">{opt.label}</span>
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

            {step === "result" && result && (
              <motion.div
                key="result"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-5"
              >
                <div className="rounded-none border border-border/40 bg-gradient-to-br from-card to-secondary/20 p-7 md:p-10 text-center relative overflow-hidden">
                  
                  <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground mb-2">Estimativa</div>
                  <div className="font-display text-4xl font-extralight text-foreground tabular-nums md:text-6xl">
                    {formatBRL(result.mid)}
                  </div>
                  <div className="text-sm text-muted-foreground mt-3 tabular-nums">
                    Faixa: <span className="text-foreground">{formatBRL(result.min)}</span> — <span className="text-foreground">{formatBRL(result.max)}</span>
                  </div>
                  <div className="inline-flex items-center gap-2 mt-4 px-3 py-1 rounded-none bg-foreground/5 text-[11px] text-muted-foreground">
                    R$ {result.pricePerM2.toLocaleString("pt-BR")}/m²
                    <span className="text-border">·</span>
                    Confiança: <span className={`font-semibold ${result.confidence === "high" ? "text-emerald-600" : result.confidence === "medium" ? "text-amber-600" : "text-muted-foreground"}`}>
                      {result.confidence === "high" ? "Alta" : result.confidence === "medium" ? "Média" : "Baixa"}
                    </span>
                  </div>
                </div>

                {result.rationale.length > 0 && (
                  <details className="rounded-none border border-border/30 bg-card/40 p-4 group">
                    <summary className="flex items-center justify-between cursor-pointer text-sm font-medium text-foreground">
                      Como chegamos a esse valor
                      <ChevronDown className="w-4 h-4 text-muted-foreground group-open:rotate-180 transition-transform" />
                    </summary>
                    <ul className="mt-3 space-y-1.5 text-xs text-muted-foreground">
                      {result.rationale.map((r, i) => (
                        <li key={i} className="flex gap-2"><span className="text-foreground/40">·</span>{r}</li>
                      ))}
                    </ul>
                  </details>
                )}

                <div>
                  <div className="flex items-center justify-between mb-3 px-1">
                    <h3 className="font-display text-xl text-foreground">Imóveis semelhantes</h3>
                    <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{result.comparables.length} encontrados</span>
                  </div>
                  {result.comparables.length === 0 ? (
                    <div className="rounded-none border border-border/30 p-6 text-center text-sm text-muted-foreground">
                      Não encontramos comparáveis diretos nessa região. A estimativa usa o baseline de mercado.
                    </div>
                  ) : (
                    <div className="grid sm:grid-cols-2 gap-3">
                      {result.comparables.map((p) => (
                        <Link
                          key={p.id}
                          to={`/imovel/${p.id}`}
                          className="group flex gap-3 p-3 rounded-none border border-border/30 hover:border-foreground/40 hover:shadow-sm transition-all bg-card/40"
                        >
                          <div className="w-24 h-20 rounded-none overflow-hidden shrink-0">
                            <img src={p.image} alt={p.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium text-foreground truncate group-hover:text-primary transition-colors">{p.title}</div>
                            <div className="text-[11px] text-muted-foreground flex items-center gap-1 truncate">
                              <MapPin className="w-3 h-3 shrink-0" />{p.location}
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-sm font-semibold text-foreground tabular-nums">{p.price}</span>
                              <span className="text-[10px] text-muted-foreground">{p.area}m²</span>
                            </div>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>

                {/* Referência de mercado: FipeZap (média da cidade), quando é BH */}
                {/belo horizonte|^bh$/i.test(form.city || "") && (
                  <div className="border border-border p-4 text-xs leading-relaxed text-muted-foreground">
                    <span className="font-display uppercase tracking-[0.2em] text-foreground">Referência FipeZap · ago/2026</span>
                    <br />
                    Venda residencial em Belo Horizonte: média de R$ 10.667/m², +2,92% em 12 meses. É a média da cidade;
                    a estimativa acima usa os imóveis comparáveis do bairro.
                  </div>
                )}

                <ValuationLead form={form} result={result} />

                <div className="grid gap-3 pt-2 sm:grid-cols-[1fr_1.4fr]">
                  <Button onClick={() => setStep("tipo")} variant="outline" className="h-12 rounded-none border-border">
                    Refinar dados
                  </Button>
                  {/* Leva o que já foi respondido para o anúncio. Vai também em
                      sessionStorage porque o anúncio passa pelo login. */}
                  <Link
                    to="/venda-seu-imovel"
                    state={{ listingPrefill: buildListingPrefill(form, selectedAmenities, result) }}
                    onClick={() => saveListingPrefill(buildListingPrefill(form, selectedAmenities, result))}
                  >
                    <Button className="h-12 w-full rounded-none bg-foreground font-display text-[11px] uppercase tracking-[0.22em] text-background hover:bg-graphite">
                      Anunciar este imóvel na {BRAND_NAME} <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  </Link>
                </div>

                <p className="text-center text-[11px] text-muted-foreground/80">
                  O anúncio já vem preenchido com os dados desta avaliação. Todo anúncio passa pela aprovação da equipe MAFUZ antes de ir ao ar.
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Navigation */}
          {step !== "result" && (
            <div className="flex items-center justify-between mt-8">
              <button
                onClick={prev}
                disabled={currentIdx === 0}
                className="flex items-center gap-2 text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Voltar</span>
              </button>
              <Button
                onClick={next}
                disabled={!canAdvance}
                className="h-12 rounded-none px-7 bg-foreground text-background hover:bg-foreground/90 disabled:opacity-40"
              >
                {step === "diferenciais" ? (
                  <>
                    <Calculator className="w-4 h-4 mr-2" />
                    Calcular valor estimado
                  </>
                ) : (
                  <>Continuar <ArrowRight className="w-4 h-4 ml-2" /></>
                )}
              </Button>
            </div>
          )}

          {step !== "result" && (
            <p className="text-[10px] text-muted-foreground/70 text-center mt-4">
              Estimativa baseada em comparáveis reais e ajustes ponderados. Não substitui laudo de avaliação.
            </p>
          )}
        </div>
      </section>
      <SiteFooter />
    </div>
  );
};

export default CalculatorPage;
