import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import FloatingWhatsApp from "@/components/FloatingWhatsApp";
import { SectionHeader } from "@/components/home/Sections";
import { CONTACT } from "@/lib/contact";

/**
 * Guia do comprador MAFUZ: o caminho de uma compra de alto padrão em Minas,
 * do perfil ao registro. Conteúdo orientativo; valores e alíquotas dependem
 * de cada município e de cada negociação, por isso não são citados aqui.
 */

const BUY_STEPS = [
  {
    t: "Perfil e região",
    d: "Defina o essencial: tipo de imóvel, número de suítes, vagas, área e as regiões que fazem sentido para a sua rotina. Em Nova Lima, BH e Lagoa Santa, poucos quilômetros mudam muito o dia a dia.",
  },
  {
    t: "Recursos e crédito",
    d: "Se houver financiamento, faça a pré-análise de crédito antes das visitas. Com recursos próprios, planeje também os custos da transação: ITBI, escritura e registro.",
  },
  {
    t: "Visitas acompanhadas",
    d: "Toda visita da MAFUZ é acompanhada por um corretor da casa. Vale visitar em horários diferentes para sentir luz, trânsito e barulho do entorno.",
  },
  {
    t: "Proposta e negociação",
    d: "A proposta é formalizada por escrito, com valor, forma de pagamento e prazos. O corretor conduz a negociação com o proprietário até o acordo.",
  },
  {
    t: "Análise documental",
    d: "Antes de assinar: matrícula atualizada do imóvel, certidões do vendedor, quitação de IPTU e condomínio e, em imóveis novos, o habite-se. Recomendamos sempre o acompanhamento de um advogado.",
  },
  {
    t: "Contrato e escritura",
    d: "Com a documentação em ordem, assina-se o contrato de compra e venda e, na quitação, a escritura pública em cartório de notas (ou o contrato do banco, quando há financiamento).",
  },
  {
    t: "ITBI e registro",
    d: "O imposto de transmissão é pago à prefeitura do município do imóvel, e o título é levado ao cartório de registro de imóveis. A propriedade só se transfere com o registro na matrícula.",
  },
];

const SELL_POINTS = [
  { t: "Documentação em dia", d: "Matrícula atualizada, IPTU e condomínio quitados aceleram a venda e evitam renegociação." },
  { t: "Preço de mercado", d: "A avaliação da MAFUZ compara imóveis semelhantes da região e a liquidez do bairro." },
  { t: "Apresentação", d: "Fotografia profissional, vídeo e ficha completa no site." },
];

const GuiaPage = () => (
  <div className="min-h-screen bg-background">
    <Navbar />
    <main className="pt-28 md:pt-36">
      <section className="mx-auto max-w-[1440px] px-4 pb-20 md:px-8 lg:px-12">
        <SectionHeader
          eyebrow="Guia Mafuz"
          title={
            <>
              Comprar bem é
              <br />
              uma sequência de boas decisões.
            </>
          }
          aside={
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              Um roteiro direto para quem vai comprar um imóvel de alto padrão em Minas Gerais. Em qualquer etapa, um
              corretor da MAFUZ acompanha você.
            </p>
          }
        />

        <ol className="mt-16 border-t border-foreground">
          {BUY_STEPS.map((s, i) => (
            <li key={s.t} className="grid gap-4 border-b border-border py-8 md:grid-cols-[6rem_18rem_1fr] md:gap-8">
              <span className="font-display text-sm font-light tabular-nums text-muted-foreground">
                {String(i + 1).padStart(2, "0")}
              </span>
              <h2 className="font-display text-xl font-light uppercase tracking-[0.1em]">{s.t}</h2>
              <p className="max-w-2xl text-[15px] leading-relaxed text-muted-foreground">{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-stone/60 py-20 md:py-24">
        <div className="mx-auto grid max-w-[1440px] gap-12 px-4 md:px-8 lg:grid-cols-[1fr_2fr] lg:px-12">
          <div>
            <p className="font-display text-[11px] uppercase tracking-[0.3em] text-muted-foreground">Para quem vende</p>
            <h2 className="mt-4 font-display text-3xl font-extralight uppercase tracking-[0.04em]">Três cuidados que aceleram a venda.</h2>
            <Link
              to="/venda-seu-imovel"
              className="mt-8 inline-flex h-12 items-center gap-2 bg-foreground px-6 font-display text-[11px] uppercase tracking-[0.24em] text-background"
            >
              Solicitar avaliação <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-px bg-border sm:grid-cols-3">
            {SELL_POINTS.map((p) => (
              <div key={p.t} className="bg-background p-6">
                <h3 className="font-display text-base font-light uppercase tracking-[0.12em]">{p.t}</h3>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{p.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-[1440px] gap-px bg-border px-0 py-px md:grid-cols-3">
        {[
          { to: "/calculadora", t: "Calculadora de financiamento", d: "Simule entrada, prazo e parcela." },
          { to: "/mercado", t: "Gabi IA · mercado", d: "Pergunte sobre bairros, preços e oportunidades." },
          { to: "/buscar-em-24h", t: "Curadoria em 24 horas", d: "Não achou? A MAFUZ procura para você." },
        ].map((c) => (
          <Link key={c.to} to={c.to} className="group bg-background px-4 py-10 md:px-8 lg:px-12 hover:bg-stone/60 transition-colors">
            <div className="flex items-start justify-between">
              <h3 className="font-display text-lg font-light uppercase tracking-[0.1em]">{c.t}</h3>
              <ArrowUpRight className="h-5 w-5 opacity-40 transition-opacity group-hover:opacity-100" />
            </div>
            <p className="mt-3 text-sm text-muted-foreground">{c.d}</p>
          </Link>
        ))}
      </section>

      <section className="mx-auto max-w-[1440px] px-4 py-16 text-sm text-muted-foreground md:px-8 lg:px-12">
        Conteúdo orientativo. Alíquotas, taxas de cartório e condições de crédito variam por município, banco e negociação.
        Fale com a MAFUZ pelo WhatsApp {CONTACT.whatsappDisplay} para uma orientação específica.
      </section>
    </main>
    <SiteFooter />
    <FloatingWhatsApp />
  </div>
);

export default GuiaPage;
