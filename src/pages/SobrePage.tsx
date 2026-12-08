import { useEffect } from "react";
import { Link } from "react-router-dom";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import { MafuzMonogram } from "@/components/BrandLogo";
import { UnitsSection } from "@/components/home/Sections";
import retrato from "@/assets/mafuz-retrato.webp";
import { BRAND_LEGAL_NAME, MAFUZ_FACTS } from "@/lib/brand";
import { linkGabi, msgGeral } from "@/lib/mensagensGabi";
import {
  IconeChave, IconeNota, IconeSeguranca, IconeEquipe, IconeCalendario, IconeFavorito, IconeSeta, IconeWhatsApp,
} from "@/components/icones/IconesMafuz";

/**
 * Nossa história: a trajetória de Fernando Mafuz e o jeito MAFUZ de atender.
 * Página estática e limpa, sem animações de rolagem.
 */
const TRAJETORIA = [
  { ano: "2006", titulo: "Morador do Vila da Serra", texto: "Fernando Mafuz passa a viver no bairro e acompanha de perto a chegada das grandes construtoras." },
  { ano: "Na planta", titulo: "Investidor", texto: "Investe em imóveis na planta e enxerga o que o mercado ainda não oferecia: ir além de vender um imóvel." },
  { ano: "2020", titulo: "Nasce a MAFUZ", texto: "A ideia sai do papel como Mafuz Imóveis de Luxo, focada no imóvel que cada cliente procura, para comprar ou alugar." },
  { ano: "Hoje", titulo: "Três endereços", texto: `Vila da Serra, Alphaville e Lagoa Santa. ${MAFUZ_FACTS.contracts} contratos e ${MAFUZ_FACTS.salesVolume} em vendas realizadas.` },
];

const SERVICOS = [
  { Icone: IconeNota, titulo: "Suporte jurídico e administrativo", texto: "Advogados à disposição do cliente em todas as transações." },
  { Icone: IconeChave, titulo: "Despachante próprio", texto: "Emissão de todas as certidões, sem o cliente correr atrás de cartório." },
  { Icone: IconeCalendario, titulo: "Financiamento", texto: "Acompanhamento do processo de crédito do início à assinatura." },
  { Icone: IconeEquipe, titulo: "Corretores do bairro", texto: "Profissionais que conhecem o Vila da Serra e a região rua por rua." },
  { Icone: IconeSeguranca, titulo: "Segurança do começo ao fim", texto: "Cada etapa documentada e explicada, da proposta ao registro." },
  { Icone: IconeFavorito, titulo: "Pós-venda", texto: "A joia da casa: seguimos junto depois da chave na mão." },
];

const VALORES = ["Transparência", "Respeito", "Segurança", "Ousadia", "Inovação", "Fidelidade", "Comprometimento"];

const ROTULO = "font-display text-[10px] uppercase tracking-[0.34em] text-muted-foreground md:text-[11px]";

const SobrePage = () => {
  useEffect(() => {
    document.title = `Nossa história · ${BRAND_LEGAL_NAME}`;
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      {/* Abertura */}
      <section className="border-b border-border">
        <div className="mx-auto grid max-w-[1200px] items-center gap-10 px-4 pb-16 pt-32 md:grid-cols-[1.2fr_1fr] md:px-8 md:pb-20 md:pt-36 lg:px-12">
          <div>
            <div className="flex items-center gap-3 text-muted-foreground">
              <MafuzMonogram className="h-3.5 w-3.5" strokeWidth={7} />
              <span className={ROTULO}>Nossa história · desde {MAFUZ_FACTS.since}</span>
            </div>
            <h1 className="mt-6 font-elegante text-5xl leading-[1.04] md:text-6xl">Uma imobiliária onde você é único.</h1>
            <p className="mt-6 max-w-lg text-[16px] leading-relaxed text-muted-foreground">
              A Mafuz Imóveis de Luxo é uma imobiliária de Nova Lima focada no imóvel que você procura, para comprar ou
              alugar, com atendimento pessoal do primeiro contato ao pós-venda.
            </p>
          </div>
          <figure className="mx-auto w-full max-w-[420px]">
            <div className="overflow-hidden rounded-[22px] bg-muted">
              <img src={retrato} alt="Fernando Mafuz, fundador da Mafuz Imóveis de Luxo" className="w-full" />
            </div>
            <figcaption className="mt-3 font-display text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
              Fernando Mafuz · Fundador · {MAFUZ_FACTS.creci}
            </figcaption>
          </figure>
        </div>
      </section>

      {/* Trajetória */}
      <section className="py-16 md:py-24">
        <div className="mx-auto max-w-[1200px] px-4 md:px-8 lg:px-12">
          <p className={ROTULO}>Como nasceu</p>
          <h2 className="mt-4 font-elegante text-4xl md:text-5xl">Do bairro para a casa.</h2>
          <ol className="mt-12 grid gap-px overflow-hidden rounded-[18px] border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
            {TRAJETORIA.map((t) => (
              <li key={t.titulo} className="bg-background p-7">
                <p className="font-elegante text-3xl">{t.ano}</p>
                <h3 className="mt-4 font-display text-sm uppercase tracking-[0.14em]">{t.titulo}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t.texto}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Frase */}
      <section className="border-y border-border bg-muted/40 py-16 md:py-20">
        <blockquote className="mx-auto max-w-3xl px-4 text-center">
          <p className="font-elegante text-3xl leading-[1.2] md:text-[2.6rem]">
            Morar no imóvel sonhado é uma das etapas mais importantes da vida. Por isso o pós-venda é a nossa joia.
          </p>
        </blockquote>
      </section>

      {/* Atendimento */}
      <section className="py-16 md:py-24">
        <div className="mx-auto max-w-[1200px] px-4 md:px-8 lg:px-12">
          <p className={ROTULO}>Atendimento personalizado</p>
          <h2 className="mt-4 font-elegante text-4xl md:text-5xl">Além das expectativas.</h2>
          <ul className="mt-12 grid gap-px overflow-hidden rounded-[18px] border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
            {SERVICOS.map(({ Icone, titulo, texto }) => (
              <li key={titulo} className="flex flex-col gap-8 bg-background p-7">
                <Icone size={26} traco={1} />
                <div>
                  <h3 className="font-display text-sm uppercase tracking-[0.12em]">{titulo}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{texto}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Missão, visão, valores */}
      <section className="border-t border-border">
        <div className="mx-auto grid max-w-[1200px] md:grid-cols-2">
          <div className="border-b border-border px-4 py-12 md:border-b-0 md:border-r md:px-8 md:py-16 lg:px-12">
            <p className={ROTULO}>Missão</p>
            <p className="mt-5 font-elegante text-2xl leading-snug md:text-3xl">
              Transformar o desejo de comprar ou alugar um imóvel numa experiência agradável, segura e transparente, do início ao fim.
            </p>
          </div>
          <div className="px-4 py-12 md:px-8 md:py-16 lg:px-12">
            <p className={ROTULO}>Visão</p>
            <p className="mt-5 font-elegante text-2xl leading-snug md:text-3xl">
              Ser referência: pensou em imóveis de luxo, pensou Mafuz Imóveis de Luxo.
            </p>
          </div>
        </div>
        <div className="border-t border-border px-4 py-10 md:px-8">
          <p className={`${ROTULO} text-center`}>Valores</p>
          <ul className="mx-auto mt-5 flex max-w-4xl flex-wrap justify-center gap-2" aria-label="Valores">
            {VALORES.map((v) => (
              <li key={v} className="rounded-full border border-border px-4 py-2 text-sm">{v}</li>
            ))}
          </ul>
        </div>
      </section>

      <UnitsSection />

      <section className="border-t border-border py-16 md:py-20">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start gap-8 px-4 md:flex-row md:items-end md:justify-between md:px-8 lg:px-12">
          <p className="max-w-2xl font-elegante text-3xl leading-tight md:text-4xl">Vamos encontrar o seu próximo endereço?</p>
          <div className="flex flex-wrap gap-3">
            <a href={linkGabi(msgGeral())} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center gap-3 rounded-full bg-foreground px-6 font-display text-[11px] uppercase tracking-[0.22em] text-background hover:opacity-85">
              <IconeWhatsApp size={16} /> Falar com a Gabi
            </a>
            <Link to="/imoveis" className="inline-flex h-12 items-center gap-3 rounded-full border border-border px-6 font-display text-[11px] uppercase tracking-[0.22em] hover:border-foreground">
              Ver imóveis <IconeSeta size={14} />
            </Link>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
};

export default SobrePage;
