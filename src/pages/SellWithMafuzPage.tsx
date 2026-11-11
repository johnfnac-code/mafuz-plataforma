import { useState, type FormEvent } from "react";
import { z } from "zod";
import { ArrowRight, Check } from "lucide-react";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import FloatingWhatsApp from "@/components/FloatingWhatsApp";
import { SectionHeader } from "@/components/home/Sections";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { CONTACT } from "@/lib/contact";
import { trackConversion } from "@/lib/analytics";
import { avisarLeadSite } from "@/lib/leadSite";
import { lerUtm } from "@/lib/utm";

/**
 * Captação de proprietários ("Venda seu imóvel com a MAFUZ").
 * Substitui o anúncio self-service da plataforma de origem: aqui o proprietário
 * pede uma avaliação, o pedido entra como lead e segue para o WhatsApp da MAFUZ.
 */

const schema = z.object({
  name: z.string().trim().min(2, "Informe seu nome"),
  phone: z.string().trim().min(10, "Informe um WhatsApp com DDD"),
  email: z.string().trim().email("E-mail inválido").or(z.literal("")),
  purpose: z.enum(["venda", "locacao", "ambos"]),
  type: z.string().min(1),
  neighborhood: z.string().trim().min(2, "Informe o bairro ou condomínio"),
  city: z.string().trim().min(2),
  area: z.string().optional(),
  expected: z.string().optional(),
  notes: z.string().max(1000).optional(),
  consent: z.literal(true, { errorMap: () => ({ message: "Precisamos do seu consentimento para entrar em contato" }) }),
});

type Form = z.infer<typeof schema>;

const TYPES = ["Casa em condomínio", "Casa", "Apartamento", "Cobertura", "Lote", "Comercial"];

const SellWithMafuzPage = () => {
  const [form, setForm] = useState<Omit<Form, "consent"> & { consent: boolean }>({
    name: "",
    phone: "",
    email: "",
    purpose: "venda",
    type: TYPES[0],
    neighborhood: "",
    city: "Nova Lima",
    area: "",
    expected: "",
    notes: "",
    consent: false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  const whatsappText = () =>
    [
      `Olá! Sou ${form.name} e quero ${form.purpose === "locacao" ? "alugar" : form.purpose === "ambos" ? "vender ou alugar" : "vender"} meu imóvel com a Mafuz.`,
      `Tipo: ${form.type}`,
      `Local: ${form.neighborhood}, ${form.city}`,
      form.area ? `Área: ${form.area} m²` : "",
      form.expected ? `Valor pretendido: ${form.expected}` : "",
    ]
      .filter(Boolean)
      .join("\n");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = schema.safeParse(form);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      parsed.error.issues.forEach((i) => (errs[String(i.path[0])] = i.message));
      setErrors(errs);
      return;
    }
    setErrors({});
    setSending(true);
    const message = [
      "[Captação · Venda seu imóvel]",
      `Finalidade: ${form.purpose}`,
      `Tipo: ${form.type}`,
      `Local: ${form.neighborhood}, ${form.city}`,
      form.area ? `Área: ${form.area} m²` : "",
      form.expected ? `Valor pretendido: ${form.expected}` : "",
      form.notes ? `Observações: ${form.notes}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      void avisarLeadSite({ nome: form.name.trim(), telefone: form.phone.trim(), email: form.email?.trim(), origem: "avaliação de imóvel", mensagem: message });
      const { error } = await supabase.from("leads").insert({
        ...lerUtm(),
        name: form.name.trim(),
        email: form.email?.trim() || `sem-email+${form.phone.replace(/\D/g, "")}@${CONTACT.emailDomain}`,
        phone: form.phone.trim(),
        city: form.city,
        property_id: null,
        contact_type: "valuation",
        notes: message,
        status: "new",
        origin: "site",
        origin_section: "venda_seu_imovel",
      });
      if (error) throw error;
      void trackConversion({ event_type: "lead_created", metadata: { section: "venda_seu_imovel" } });
    } catch {
      // O WhatsApp abaixo garante que o pedido chegue mesmo se o registro falhar.
    } finally {
      setSending(false);
      setSent(true);
      window.open(`${CONTACT.whatsappLink}?text=${encodeURIComponent(whatsappText())}`, "_blank", "noopener");
      toast({ title: "Pedido recebido", description: "Um corretor da Mafuz vai falar com você pelo WhatsApp." });
    }
  };

  const field = "h-12 w-full border border-border bg-background px-4 text-[15px] focus:border-foreground focus:outline-none";
  const label = "font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground";

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="pt-28 md:pt-36">
        <div className="mx-auto grid max-w-[1440px] gap-16 px-4 pb-24 md:px-8 lg:grid-cols-[1fr_1.15fr] lg:px-12">
          <div>
            <SectionHeader
              eyebrow="Para proprietários"
              title={
                <>
                  Venda seu imóvel
                  <br />
                  com a Mafuz.
                </>
              }
            />
            <p className="mt-8 max-w-md text-base leading-relaxed text-muted-foreground">
              Conte um pouco sobre o imóvel. Um corretor da MAFUZ retorna pelo WhatsApp para combinar a avaliação, sem
              compromisso.
            </p>
            <ul className="mt-10 space-y-4 border-t border-border pt-8">
              {[
                "Avaliação baseada em imóveis comparáveis da região",
                "Fotografia profissional e ficha completa no site",
                "Divulgação na carteira, no site e com a Gabi IA",
                "Corretor dedicado da primeira visita ao registro",
              ].map((t) => (
                <li key={t} className="flex gap-3 text-sm">
                  <Check className="mt-0.5 h-4 w-4 shrink-0" /> {t}
                </li>
              ))}
            </ul>
          </div>

          {sent ? (
            <div className="flex flex-col justify-center border border-border bg-card p-8 md:p-12">
              <h2 className="font-display text-3xl font-extralight uppercase tracking-[0.04em]">Recebemos seu pedido.</h2>
              <p className="mt-4 max-w-md text-muted-foreground">
                Abrimos o WhatsApp da MAFUZ com os dados do imóvel. Se a janela não abriu, fale com a gente pelo número{" "}
                {CONTACT.whatsappDisplay}.
              </p>
              <a
                href={`${CONTACT.whatsappLink}?text=${encodeURIComponent(whatsappText())}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-8 inline-flex h-12 w-fit items-center gap-2 bg-foreground px-6 font-display text-[11px] uppercase tracking-[0.24em] text-background"
              >
                Abrir WhatsApp <ArrowRight className="h-4 w-4" />
              </a>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="grid gap-6 border border-border bg-card p-6 md:p-10 sm:grid-cols-2">
              <div className="sm:col-span-2 grid grid-cols-3 border border-border" role="radiogroup" aria-label="Finalidade">
                {(
                  [
                    ["venda", "Vender"],
                    ["locacao", "Alugar"],
                    ["ambos", "Os dois"],
                  ] as const
                ).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={form.purpose === v}
                    onClick={() => set("purpose", v)}
                    className={`h-12 font-display text-[11px] uppercase tracking-[0.24em] ${
                      form.purpose === v ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>

              <label className="grid gap-2">
                <span className={label}>Nome</span>
                <input id="sell-name" className={field} value={form.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" />
                {errors.name && <span className="text-xs text-destructive">{errors.name}</span>}
              </label>
              <label className="grid gap-2">
                <span className={label}>WhatsApp</span>
                <input id="sell-phone" className={field} value={form.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" autoComplete="tel" placeholder="(31) 9 0000-0000" />
                {errors.phone && <span className="text-xs text-destructive">{errors.phone}</span>}
              </label>
              <label className="grid gap-2 sm:col-span-2">
                <span className={label}>E-mail (opcional)</span>
                <input id="sell-email" className={field} value={form.email} onChange={(e) => set("email", e.target.value)} type="email" autoComplete="email" />
                {errors.email && <span className="text-xs text-destructive">{errors.email}</span>}
              </label>
              <label className="grid gap-2">
                <span className={label}>Tipo de imóvel</span>
                <select id="sell-type" className={field} value={form.type} onChange={(e) => set("type", e.target.value)}>
                  {TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-2">
                <span className={label}>Cidade</span>
                <select id="sell-city" className={field} value={form.city} onChange={(e) => set("city", e.target.value)}>
                  {["Nova Lima", "Belo Horizonte", "Lagoa Santa", "Vespasiano", "Brumadinho", "Outra"].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-2 sm:col-span-2">
                <span className={label}>Bairro ou condomínio</span>
                <input id="sell-neighborhood" className={field} value={form.neighborhood} onChange={(e) => set("neighborhood", e.target.value)} placeholder="Ex.: Alphaville Lagoa dos Ingleses" />
                {errors.neighborhood && <span className="text-xs text-destructive">{errors.neighborhood}</span>}
              </label>
              <label className="grid gap-2">
                <span className={label}>Área privativa (m²)</span>
                <input id="sell-area" className={field} value={form.area} onChange={(e) => set("area", e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" />
              </label>
              <label className="grid gap-2">
                <span className={label}>Valor pretendido (opcional)</span>
                <input id="sell-expected" className={field} value={form.expected} onChange={(e) => set("expected", e.target.value)} placeholder="R$" />
              </label>
              <label className="grid gap-2 sm:col-span-2">
                <span className={label}>Algo que devemos saber?</span>
                <textarea id="sell-notes" className={`${field} h-28 py-3`} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
              </label>
              <label className="flex gap-3 text-sm text-muted-foreground sm:col-span-2">
                <input id="sell-consent" type="checkbox" className="mt-1 h-4 w-4 accent-[hsl(var(--ink))]" checked={form.consent} onChange={(e) => set("consent", e.target.checked)} />
                <span>
                  Autorizo a MAFUZ a usar estes dados para entrar em contato sobre a avaliação do meu imóvel, conforme a{" "}
                  <a href="/institucional/privacidade" className="underline">política de privacidade</a>.
                </span>
              </label>
              {errors.consent && <span className="-mt-3 text-xs text-destructive sm:col-span-2">{errors.consent}</span>}
              <button
                type="submit"
                disabled={sending}
                className="flex h-14 items-center justify-center gap-2 bg-foreground font-display text-[11px] uppercase tracking-[0.26em] text-background hover:bg-graphite disabled:opacity-60 sm:col-span-2"
              >
                {sending ? "Enviando" : "Solicitar avaliação"} <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>
      </main>
      <SiteFooter />
      <FloatingWhatsApp />
    </div>
  );
};

export default SellWithMafuzPage;
