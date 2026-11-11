import { useState } from "react";
import { motion } from "framer-motion";
import { Link, useSearchParams } from "react-router-dom";
import {
  Clock, Send, Loader2, Check, ShieldCheck, Sparkles, Search,
  Network, Phone, ArrowLeft,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import { supabase } from "@/integrations/supabase/client";
import { getMainAgencyId } from "@/lib/mainAgency";
import { trackConversion } from "@/lib/analytics";
import { toast } from "@/hooks/use-toast";
import { BRAND_NAME, BRAND_AI_NAME } from "@/lib/brand";
import { CONTACT } from "@/lib/contact";
import { avisarLeadSite } from "@/lib/leadSite";
import { linkGabi, msgBusca } from "@/lib/mensagensGabi";
import { lerUtm } from "@/lib/utm";

const PROMISES = [
  {
    icon: Network,
    title: "Acesso à rede off-market",
    desc: "Buscamos em proprietários diretos, parceiros e estoque privado de outras imobiliárias premium.",
  },
  {
    icon: Search,
    title: "Curadoria 100% personalizada",
    desc: "Um especialista sênior estuda seu pedido e seleciona apenas opções aderentes ao seu perfil.",
  },
  {
    icon: ShieldCheck,
    title: "Confidencialidade total",
    desc: "Seus dados ficam restritos ao time de curadoria. Sem disparos massivos, sem leilão.",
  },
  {
    icon: Sparkles,
    title: "Resposta em até 24h",
    desc: "Você recebe pelo WhatsApp uma seleção curta com fotos, valores e contexto de cada imóvel.",
  },
];

const STEPS = [
  { n: "01", title: "Você descreve o imóvel ideal", desc: "Bairro, área, valor, suítes, lazer e qualquer detalhe que importa." },
  { n: "02", title: `Acionamos a curadoria ${BRAND_NAME}`, desc: "O time consulta nosso estoque + rede de parceiros e captadores." },
  { n: "03", title: "Validamos cada opção", desc: "Confirmamos disponibilidade, valor real e estado de conservação." },
  { n: "04", title: "Enviamos no WhatsApp em 24h", desc: "Recebe um dossier curto com 1-3 imóveis prontos para visita." },
];

export default function FindIn24hPage() {
  const [params] = useSearchParams();
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [propertyType, setPropertyType] = useState(params.get("tipo") || "apartment");
  const [transaction, setTransaction] = useState<"buy" | "rent">((params.get("operacao") as any) || "buy");
  const [city, setCity] = useState("");
  const [neighborhoods, setNeighborhoods] = useState("");
  const [budget, setBudget] = useState("");
  const [bedrooms, setBedrooms] = useState("");
  const [area, setArea] = useState("");
  const [description, setDescription] = useState(params.get("q") || "");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !phone) {
      toast({ title: "Preencha nome e telefone", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const fullNotes = [
        `Tipo: ${propertyType}`,
        `Operação: ${transaction === "buy" ? "Compra" : "Locação"}`,
        city && `Cidade: ${city}`,
        neighborhoods && `Bairros: ${neighborhoods}`,
        budget && `Orçamento: ${budget}`,
        bedrooms && `Quartos: ${bedrooms}`,
        area && `Área: ${area}m²`,
        description && `Descrição: ${description}`,
      ].filter(Boolean).join(" | ");

      const mainAgencyId = await getMainAgencyId();
      if (mainAgencyId) {
        await supabase.from("agency_leads").insert({
          agency_user_id: mainAgencyId,
          name,
          phone,
          email: email || null,
          property_interest: description.slice(0, 200) || `${propertyType} · ${neighborhoods}`,
          interest: transaction,
          source: "find_in_24h_page",
          stage: "new",
          priority: "high",
          budget_range: budget || null,
          notes: fullNotes,
        });
      }

      void avisarLeadSite({ nome: name, telefone: phone, email, finalidade: transaction, origem: "busca em 24h", mensagem: fullNotes });
      await supabase.from("leads").insert({
        ...lerUtm(),
        name,
        email: email || "nao-informado@mafuz.com.br",
        phone,
        city: city || "Brasil",
        contact_type: "general",
        notes: fullNotes,
        status: "new",
        origin: "find_in_24h_page",
        origin_section: "dedicated_page",
      });

      trackConversion({
        event_type: "lead_created",
        metadata: { source: "find_in_24h_page", property_type: propertyType, transaction },
      });

      setSubmitted(true);
      toast({ title: "Pedido recebido!", description: `A curadoria ${BRAND_NAME} retorna em até 24h.` });
    } catch (err) {
      console.error(err);
      toast({ title: "Erro ao enviar", description: "Tente novamente em instantes.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Navbar />

      <main className="flex-1 pt-28 pb-20">
        <div className="container max-w-5xl mx-auto px-4 md:px-8">
          <Link to="/mercado" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors mb-8">
            <ArrowLeft className="w-3.5 h-3.5" /> Voltar para {BRAND_AI_NAME}
          </Link>

          {/* Hero */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="text-center mb-12"
          >
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-none bg-primary/10 border border-primary/20 mb-5">
              <Clock className="w-3.5 h-3.5 text-primary" />
              <span className="text-[10px] uppercase tracking-[0.3em] text-primary font-medium">Curadoria 24h</span>
            </div>
            <h1 className="font-display text-3xl md:text-5xl font-semibold text-foreground mb-4 tracking-tight">
              Encontramos seu imóvel <span className="text-gradient">em até 24h</span>
            </h1>
            <p className="text-base md:text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed">
              Nem todo imóvel está nas plataformas. Nossa rede curada de proprietários, parceiros e captadores garante acesso ao que é raro — entregue na sua mão em menos de um dia.
            </p>
          </motion.div>

          {/* Promises grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-14">
            {PROMISES.map((p, i) => {
              const Icon = p.icon;
              return (
                <motion.div
                  key={p.title}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.4, delay: i * 0.08 }}
                  className="rounded-2xl border border-border/40 bg-card/60 backdrop-blur-sm p-5 flex gap-4 hover:border-primary/30 transition-colors"
                >
                  <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-semibold text-foreground mb-1">{p.title}</h3>
                    <p className="text-xs text-muted-foreground leading-relaxed">{p.desc}</p>
                  </div>
                </motion.div>
              );
            })}
          </div>

          {/* Steps */}
          <div className="mb-14">
            <h2 className="font-display text-xl md:text-2xl font-semibold text-foreground text-center mb-8">Como funciona</h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              {STEPS.map((s, i) => (
                <motion.div
                  key={s.n}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.4, delay: i * 0.1 }}
                  className="rounded-xl border border-border/30 p-4"
                >
                  <span className="font-display text-xs text-primary tabular-nums">{s.n}</span>
                  <h4 className="font-display text-sm font-semibold text-foreground mt-1 mb-1">{s.title}</h4>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">{s.desc}</p>
                </motion.div>
              ))}
            </div>
          </div>

          {/* Form */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            id="form"
            className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/8 via-card to-card p-6 md:p-10 shadow-lg"
          >
            {submitted ? (
              <div className="text-center py-10">
                <div className="w-16 h-16 rounded-none bg-primary/15 flex items-center justify-center mx-auto mb-5">
                  <Check className="w-8 h-8 text-primary" />
                </div>
                <h3 className="font-display text-2xl font-semibold text-foreground mb-2">Pedido recebido</h3>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  Nossa curadoria já está acionada. Você recebe a seleção pelo WhatsApp em até <strong className="text-foreground">24 horas</strong>.
                </p>
                <Link to="/imoveis" className="inline-flex items-center gap-2 mt-6 px-5 py-2.5 rounded-none bg-foreground text-background text-xs font-medium hover:opacity-90 transition-opacity">
                  Explorar imóveis publicados <Sparkles className="w-3 h-3" />
                </Link>
              </div>
            ) : (
              <>
                <div className="text-center mb-6">
                  <h3 className="font-display text-xl md:text-2xl font-semibold text-foreground mb-1">Conte o que você procura</h3>
                  <p className="text-xs text-muted-foreground">Quanto mais detalhe, mais cirúrgica a entrega.</p>
                </div>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <input
                      type="text" value={name} onChange={(e) => setName(e.target.value)}
                      placeholder="Nome completo *" required
                      className="bg-background border border-border/50 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-primary/50"
                    />
                    <input
                      type="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
                      placeholder="WhatsApp *" required inputMode="tel"
                      className="bg-background border border-border/50 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-primary/50"
                    />
                  </div>
                  <input
                    type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                    placeholder="E-mail (opcional)" inputMode="email"
                    className="w-full bg-background border border-border/50 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-primary/50"
                  />

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <select value={propertyType} onChange={(e) => setPropertyType(e.target.value)}
                      className="bg-background border border-border/50 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-primary/50">
                      <option value="apartment">Apartamento</option>
                      <option value="house">Casa</option>
                      <option value="penthouse">Cobertura</option>
                      <option value="mansion">Mansão</option>
                      <option value="commercial">Comercial</option>
                      <option value="land">Terreno</option>
                    </select>
                    <select value={transaction} onChange={(e) => setTransaction(e.target.value as any)}
                      className="bg-background border border-border/50 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-primary/50">
                      <option value="buy">Comprar</option>
                      <option value="rent">Alugar</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Cidade"
                      className="bg-background border border-border/50 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-primary/50" />
                    <input value={neighborhoods} onChange={(e) => setNeighborhoods(e.target.value)} placeholder="Bairros desejados"
                      className="bg-background border border-border/50 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-primary/50" />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <input value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="Orçamento (ex: até R$ 3M)"
                      className="bg-background border border-border/50 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-primary/50" />
                    <input value={bedrooms} onChange={(e) => setBedrooms(e.target.value)} placeholder="Quartos / suítes"
                      className="bg-background border border-border/50 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-primary/50" />
                    <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="Área mínima (m²)" inputMode="numeric"
                      className="bg-background border border-border/50 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-primary/50" />
                  </div>

                  <textarea
                    value={description} onChange={(e) => setDescription(e.target.value)} rows={4}
                    placeholder="Detalhes essenciais: vista, lazer, automação, vagas, perfil de vizinhança, qualquer requisito não negociável..."
                    className="w-full bg-background border border-border/50 rounded-xl px-4 py-3 text-sm resize-none focus:outline-none focus:border-primary/50"
                  />

                  <button
                    type="submit" disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-foreground text-background text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    {loading ? "Enviando para a curadoria..." : "Acionar curadoria 24h"}
                  </button>

                  <p className="text-[10px] text-muted-foreground/70 text-center flex items-center justify-center gap-1.5">
                    <ShieldCheck className="w-3 h-3" /> Dados confidenciais · LGPD · Sem disparos automatizados
                  </p>
                </form>
              </>
            )}
          </motion.div>

          <div className="mt-10 text-center">
            <a
              href={linkGabi(msgBusca("um imóvel com a curadoria em 24 horas da Mafuz."))}
              target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <Phone className="w-3 h-3" /> Prefere falar agora? Chame no WhatsApp
            </a>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
