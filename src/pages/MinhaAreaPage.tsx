import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import PropertyCard from "@/components/PropertyCard";
import { MafuzMonogram } from "@/components/BrandLogo";
import { IconeCalendario, IconeFavorito, IconeWhatsApp } from "@/components/icones/IconesMafuz";
import { fetchPropertiesByCodigos } from "@/lib/dbProperty";
import { linkGabi } from "@/lib/mensagensGabi";
import {
  type AlertaArea,
  type DadosArea,
  areaDisponivel,
  definirAlerta,
  favoritarNaArea,
  foneBonito,
  minhaArea,
  sairDaArea,
  tokenArea,
} from "@/lib/areaCliente";
import type { Property } from "@/data/properties";

/**
 * Área do cliente MAFUZ: favoritos, alerta de imóveis novos (o Radar da Gabi),
 * visitas e seleções. Login pelo WhatsApp com código de 6 dígitos, sem senha.
 */

type Aba = "favoritos" | "alerta" | "visitas" | "selecoes";

const rotulo = "font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground";
const campo = "h-12 w-full border border-border bg-background px-4 text-[15px] outline-none transition-colors focus:border-foreground";
const botao = "flex h-12 items-center justify-center gap-3 bg-foreground px-6 font-display text-[11px] uppercase tracking-[0.24em] text-background transition-colors hover:bg-graphite disabled:opacity-50";

const GradeImoveis = ({ codigos, vazio }: { codigos: string[]; vazio: React.ReactNode }) => {
  const [lista, setLista] = useState<Property[] | null>(null);
  const chave = codigos.join(",");
  useEffect(() => {
    let vivo = true;
    setLista(null);
    fetchPropertiesByCodigos(chave ? chave.split(",") : [])
      .then((l) => vivo && setLista(l))
      .catch(() => vivo && setLista([]));
    return () => {
      vivo = false;
    };
  }, [chave]);
  if (lista === null) return <p className="py-10 text-sm text-muted-foreground">Carregando imóveis</p>;
  if (!lista.length) return <>{vazio}</>;
  return (
    <div className="grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
      {lista.map((p, i) => (
        <PropertyCard key={p.id} property={p} index={i} />
      ))}
    </div>
  );
};

const TIPOS = [
  ["", "Qualquer tipo"],
  ["casa", "Casa"],
  ["apartamento", "Apartamento"],
  ["cobertura", "Cobertura"],
  ["lote", "Lote"],
  ["comercial", "Comercial"],
] as const;

const FormAlerta = ({ alerta, onSalvo }: { alerta: AlertaArea | null; onSalvo: (a: AlertaArea | null) => void }) => {
  const f = alerta?.filtros || {};
  const [finalidade, setFinalidade] = useState<"venda" | "locacao">(f.finalidade || "venda");
  const [tipo, setTipo] = useState(f.tipo || "");
  const [bairros, setBairros] = useState((f.bairros || []).join(", "));
  const [precoMax, setPrecoMax] = useState(f.preco_max ? String(f.preco_max) : "");
  const [quartos, setQuartos] = useState(f.dormitorios_min ? String(f.dormitorios_min) : "");
  const [msg, setMsg] = useState("");
  const [salvando, setSalvando] = useState(false);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    setMsg("");
    try {
      const a = await definirAlerta({
        ativo: true,
        filtros: {
          finalidade,
          tipo: tipo || undefined,
          bairros: bairros.split(",").map((b) => b.trim()).filter(Boolean),
          preco_max: +precoMax.replace(/\D/g, "") || undefined,
          dormitorios_min: +quartos || undefined,
        },
      });
      onSalvo(a);
      setMsg("Alerta salvo. A Gabi avisa no seu WhatsApp quando entrar um imóvel com este perfil.");
    } catch (x) {
      setMsg(x instanceof Error ? x.message : "Não foi possível salvar.");
    } finally {
      setSalvando(false);
    }
  };

  const pausar = async () => {
    setSalvando(true);
    try {
      onSalvo(await definirAlerta({ ativo: !(alerta && alerta.ativo) }));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <form onSubmit={salvar} className="grid max-w-[760px] gap-5 sm:grid-cols-2">
      <label className="block">
        <span className={rotulo}>Finalidade</span>
        <select id="alerta-finalidade" className={`${campo} mt-2`} value={finalidade} onChange={(e) => setFinalidade(e.target.value as "venda" | "locacao")}>
          <option value="venda">Comprar</option>
          <option value="locacao">Alugar</option>
        </select>
      </label>
      <label className="block">
        <span className={rotulo}>Tipo</span>
        <select id="alerta-tipo" className={`${campo} mt-2`} value={tipo} onChange={(e) => setTipo(e.target.value)}>
          {TIPOS.map(([v, r]) => (
            <option key={v} value={v}>
              {r}
            </option>
          ))}
        </select>
      </label>
      <label className="block sm:col-span-2">
        <span className={rotulo}>Bairros ou condomínios (separe por vírgula)</span>
        <input id="alerta-bairros" className={`${campo} mt-2`} value={bairros} onChange={(e) => setBairros(e.target.value)} placeholder="Vila da Serra, Alphaville, Belvedere" />
      </label>
      <label className="block">
        <span className={rotulo}>Valor máximo (R$)</span>
        <input id="alerta-preco" className={`${campo} mt-2 tabular-nums`} inputMode="numeric" value={precoMax} onChange={(e) => setPrecoMax(e.target.value.replace(/\D/g, ""))} placeholder="3000000" />
      </label>
      <label className="block">
        <span className={rotulo}>Quartos, no mínimo</span>
        <input id="alerta-quartos" className={`${campo} mt-2 tabular-nums`} inputMode="numeric" value={quartos} onChange={(e) => setQuartos(e.target.value.replace(/\D/g, "").slice(0, 1))} placeholder="3" />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button className={botao} disabled={salvando}>
          Salvar alerta
        </button>
        {alerta && (
          <button type="button" onClick={pausar} disabled={salvando} className="flex h-12 items-center border border-border px-6 font-display text-[11px] uppercase tracking-[0.24em] hover:border-foreground">
            {alerta.ativo ? "Pausar alertas" : "Retomar alertas"}
          </button>
        )}
      </div>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-2">{msg}</p>}
    </form>
  );
};

const MinhaAreaPage = () => {
  const [sp, setSp] = useSearchParams();
  const salvar = sp.get("salvar");
  const [dados, setDados] = useState<DadosArea | null>(null);
  const [carregando, setCarregando] = useState(() => !!tokenArea());
  const [aba, setAba] = useState<Aba>("favoritos");

  useEffect(() => {
    document.title = "Área do cliente · Mafuz Imóveis de Luxo";
  }, []);

  const carregar = useCallback(async () => {
    if (!tokenArea()) {
      setCarregando(false);
      return;
    }
    try {
      let d = await minhaArea();
      if (salvar) {
        try {
          d = { ...d, favoritos: await favoritarNaArea(salvar, "adicionar") };
        } catch {
          /* ignora */
        }
        setSp({}, { replace: true });
      }
      setDados(d);
    } catch {
      setDados(null);
    } finally {
      setCarregando(false);
    }
  }, [salvar, setSp]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const abas = useMemo(
    () =>
      [
        ["favoritos", `Favoritos${dados?.favoritos.length ? ` (${dados.favoritos.length})` : ""}`],
        ["alerta", "Alerta de imóveis"],
        ["visitas", `Visitas${dados?.visitas.length ? ` (${dados.visitas.length})` : ""}`],
        ["selecoes", "Seleções da Gabi"],
      ] as [Aba, string][],
    [dados],
  );

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-[1440px] px-4 pb-20 pt-28 md:px-8 md:pt-32 lg:px-12">
        {!areaDisponivel() ? (
          <p className="mx-auto max-w-[52ch] text-center text-muted-foreground">A área do cliente está indisponível no momento.</p>
        ) : carregando ? (
          <p className="py-20 text-center text-sm text-muted-foreground">Carregando sua área</p>
        ) : !dados ? (
          <Navigate to={`/login?perfil=cliente${salvar ? `&salvar=${encodeURIComponent(salvar)}` : ""}`} replace />
        ) : (
          <>
            <header className="flex flex-wrap items-end justify-between gap-6 border-b border-border pb-8">
              <div>
                <p className={`${rotulo} flex items-center gap-3`}>
                  <MafuzMonogram className="h-3.5 w-3.5" strokeWidth={7} /> Área do cliente
                </p>
                <h1 className="mt-4 font-display text-3xl font-extralight uppercase tracking-[0.04em] md:text-4xl">
                  {dados.nome ? `Olá, ${dados.nome.split(" ")[0]}` : "Sua MAFUZ"}
                </h1>
                <p className="mt-2 text-sm text-muted-foreground">{foneBonito(dados.fone)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a href={linkGabi("Olá, Gabi! Vim pela minha área no site da MAFUZ.")} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center gap-2 border border-border px-4 font-display text-[10px] uppercase tracking-[0.22em] hover:border-foreground">
                  <IconeWhatsApp size={14} /> Falar com a Gabi
                </a>
                <button
                  onClick={() => {
                    sairDaArea();
                    setDados(null);
                  }}
                  className="flex h-11 items-center px-4 font-display text-[10px] uppercase tracking-[0.22em] text-muted-foreground hover:text-foreground"
                >
                  Sair
                </button>
              </div>
            </header>

            <nav className="mt-6 flex gap-6 overflow-x-auto border-b border-border" aria-label="Seções da área do cliente">
              {abas.map(([k, r]) => (
                <button
                  key={k}
                  onClick={() => setAba(k)}
                  className={`-mb-px shrink-0 border-b-2 pb-3 font-display text-[10px] uppercase tracking-[0.24em] transition-colors ${aba === k ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                >
                  {r}
                </button>
              ))}
            </nav>

            <section className="mt-10">
              {aba === "favoritos" && (
                <GradeImoveis
                  codigos={dados.favoritos}
                  vazio={
                    <div className="max-w-[52ch] py-6">
                      <IconeFavorito size={22} className="text-muted-foreground" />
                      <p className="mt-4">Nenhum imóvel salvo ainda.</p>
                      <p className="mt-2 text-sm text-muted-foreground">Na ficha de qualquer imóvel, toque em Salvar. Ele aparece aqui e a Gabi passa a conhecer melhor o seu gosto.</p>
                      <Link to="/imoveis" className={`${botao} mt-6 inline-flex`}>
                        Ver imóveis
                      </Link>
                    </div>
                  }
                />
              )}
              {aba === "alerta" && (
                <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
                  <FormAlerta alerta={dados.alerta} onSalvo={(a) => setDados((d) => (d ? { ...d, alerta: a } : d))} />
                  <aside className="border-l border-border pl-6 text-sm leading-relaxed text-muted-foreground">
                    <p className={rotulo}>Como funciona</p>
                    <p className="mt-3">Quando entra na carteira da MAFUZ, ou tem o preço reduzido, um imóvel com este perfil, a Gabi avisa no seu WhatsApp. No máximo um aviso por dia, em horário comercial.</p>
                    {dados.alerta && (
                      <p className="mt-4 text-foreground">
                        Situação: {dados.alerta.ativo ? "ativo" : "pausado"}
                        {dados.alerta.ultimoEnvio ? ` · último aviso em ${new Date(dados.alerta.ultimoEnvio).toLocaleDateString("pt-BR")}` : ""}
                      </p>
                    )}
                  </aside>
                </div>
              )}
              {aba === "visitas" &&
                (dados.visitas.length ? (
                  <ul className="max-w-[860px] border-t border-border">
                    {dados.visitas.map((v) => (
                      <li key={`${v.codigo}-${v.data}-${v.hora}`} className="grid gap-2 border-b border-border py-5 sm:grid-cols-[160px_minmax(0,1fr)_auto] sm:items-center">
                        <span className="flex items-center gap-2 tabular-nums">
                          <IconeCalendario size={16} /> {v.data.split("-").reverse().join("/")} · {v.hora}
                        </span>
                        <span>
                          Imóvel cód. {v.codigo}
                          {v.bairro ? ` · ${v.bairro}` : ""}
                          {v.url && (
                            <a href={v.url} className="ml-3 font-display text-[10px] uppercase tracking-[0.2em] underline-offset-4 hover:underline">
                              Ver ficha
                            </a>
                          )}
                        </span>
                        <span className={`font-display text-[10px] uppercase tracking-[0.2em] ${v.status === "confirmada" ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}>
                          {v.status === "confirmada" ? "Confirmada" : v.status === "cancelada" ? "Cancelada" : "Aguardando confirmação"}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="max-w-[52ch] text-muted-foreground">Nenhuma visita marcada. Para agendar, abra a ficha do imóvel ou fale com a Gabi.</p>
                ))}
              {aba === "selecoes" &&
                (dados.selecoes.length ? (
                  <ul className="max-w-[860px] border-t border-border">
                    {dados.selecoes.map((s) => (
                      <li key={s.url} className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-5">
                        <span>
                          {s.titulo || "Seleção da Gabi"} · {s.imoveis} imóveis
                          <span className="ml-3 text-sm text-muted-foreground">{new Date(s.ts).toLocaleDateString("pt-BR")}</span>
                        </span>
                        <a href={s.url} className="font-display text-[10px] uppercase tracking-[0.22em] underline-offset-4 hover:underline">
                          Abrir seleção
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="max-w-[52ch] text-muted-foreground">Quando a Gabi montar uma seleção de imóveis para você, ela fica guardada aqui.</p>
                ))}
            </section>
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
};

export default MinhaAreaPage;
