/**
 * Apresentação premium MAFUZ para o cliente (PDF).
 *
 * O corretor ou a administração escolhe os imóveis (por código ou vindo da
 * seleção montada na página do imóvel), escreve uma mensagem, liga ou desliga
 * mapa, galeria e valores, e salva em PDF pelo navegador (Imprimir > Salvar
 * como PDF). Capa, mapa com os imóveis numerados, uma página por imóvel e o
 * contato da unidade no fim.
 *
 * Mundo 3D fica de fora de propósito: é exclusivo da White Stone. O tour
 * virtual do imóvel, quando existe, entra como link.
 */
import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { ArrowDown, ArrowUp, Loader2, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { fetchPropertiesByCodigos } from "@/lib/dbProperty";
import { codigoParaSelecao } from "@/lib/selecaoCliente";
import { MAFUZ_UNITS } from "@/lib/brand";
import { MafuzMonogram } from "@/components/BrandLogo";
import type { Property } from "@/data/properties";

const PAPEIS_EQUIPE = ["broker", "agency", "super_admin"];
const CHAVE_MAPA = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

const brl = (v?: number) =>
  v ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v) : "Sob consulta";
const resumo = (t: string, n = 700) => {
  const limpo = (t || "").replace(/\s+/g, " ").trim();
  return limpo.length > n ? `${limpo.slice(0, n).replace(/\s\S*$/, "")}…` : limpo;
};

/** Mapa estático do Google com os imóveis numerados na ordem da apresentação. */
export function urlMapa(imoveis: Property[], chave?: string): string | null {
  const pontos = imoveis
    .map((p, i) => ({ i: i + 1, lat: p.coordinates?.lat, lng: p.coordinates?.lng }))
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.lat !== 0);
  if (!chave || pontos.length === 0) return null;
  const marcadores = pontos
    .slice(0, 9)
    .map((p) => `&markers=${encodeURIComponent(`color:0x1d1d1b|label:${p.i}|${p.lat!.toFixed(5)},${p.lng!.toFixed(5)}`)}`)
    .join("");
  const estilo = ["feature:poi|visibility:off", "feature:transit|visibility:off", "saturation:-100"].map((s) => `&style=${encodeURIComponent(s)}`).join("");
  return `https://maps.googleapis.com/maps/api/staticmap?size=640x400&scale=2&maptype=roadmap${estilo}${marcadores}&key=${encodeURIComponent(chave)}`;
}

const ApresentacaoPage = () => {
  const { user, roles, profile, loading } = useAuth();
  const [sp] = useSearchParams();
  const [imoveis, setImoveis] = useState<Property[]>([]);
  const [codigos, setCodigos] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [cliente, setCliente] = useState((sp.get("n") || "").slice(0, 40));
  const [mensagem, setMensagem] = useState("");
  const [corretor, setCorretor] = useState("");
  const [contato, setContato] = useState("");
  const [unidadeId, setUnidadeId] = useState<string>(MAFUZ_UNITS[0].id);
  const [mostrar, setMostrar] = useState({ mapa: true, galeria: true, valores: true, descricao: true });

  useEffect(() => {
    if (profile) {
      setCorretor((v) => v || profile.full_name || "");
      setContato((v) => v || profile.phone || "");
    }
  }, [profile]);

  const adicionar = async (lista: string[]) => {
    const limpos = lista.map((c) => c.trim()).filter((c) => /^[\w-]{1,40}$/.test(c));
    if (!limpos.length) return;
    setBuscando(true);
    setAviso("");
    try {
      const achados = await fetchPropertiesByCodigos(limpos);
      setImoveis((atual) => {
        const ids = new Set(atual.map((p) => p.id));
        return [...atual, ...achados.filter((p) => !ids.has(p.id))].slice(0, 12);
      });
      const faltando = limpos.length - achados.length;
      if (faltando > 0) setAviso(`${faltando} código(s) não encontrado(s) entre os imóveis publicados.`);
    } finally {
      setBuscando(false);
    }
  };

  // Vindo da seleção (?c=1,2,3)
  useEffect(() => {
    const c = sp.get("c");
    if (c) void adicionar(c.split(","));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mover = (i: number, d: -1 | 1) =>
    setImoveis((l) => {
      const n = [...l];
      const j = i + d;
      if (j < 0 || j >= n.length) return l;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  const unidade = MAFUZ_UNITS.find((u) => u.id === unidadeId) || MAFUZ_UNITS[0];
  const mapa = useMemo(() => (mostrar.mapa ? urlMapa(imoveis, CHAVE_MAPA) : null), [imoveis, mostrar.mapa]);
  const hoje = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
  const origem = typeof window !== "undefined" ? window.location.origin : "https://mafuzimoveisdeluxo.com";

  if (!loading && !user) return <Navigate to="/login" replace />;
  if (!loading && user && !roles.some((r) => PAPEIS_EQUIPE.includes(String(r)))) return <Navigate to="/painel" replace />;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <style>{`
        @media print {
          .no-print { display: none !important; }
          @page { size: A4; margin: 0; }
          html, body { background: #fff !important; }
          .folha { box-shadow: none !important; margin: 0 !important; break-after: page; }
          .folha:last-child { break-after: auto; }
        }
        .folha { width: 210mm; min-height: 297mm; padding: 18mm 16mm; background: #fff; color: #1d1d1b; margin: 0 auto 24px; box-shadow: 0 1px 12px rgba(0,0,0,.08); position: relative; }
        .folha .rotulo { font-size: 9px; letter-spacing: .24em; text-transform: uppercase; color: #8a877f; }
        .folha .rodape { position: absolute; left: 16mm; right: 16mm; bottom: 10mm; display: flex; justify-content: space-between; font-size: 8px; letter-spacing: .18em; text-transform: uppercase; color: #8a877f; }
        @media screen and (max-width: 860px) { .folha { width: 100%; min-height: auto; padding: 24px 18px 48px; } }
      `}</style>

      {/* Painel de montagem */}
      <div className="no-print border-b border-border bg-background">
        <div className="mx-auto max-w-[900px] space-y-5 px-4 py-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link to="/painel" className="font-display text-[10px] uppercase tracking-[0.24em] text-muted-foreground hover:text-foreground">
              Voltar ao painel
            </Link>
            <button
              onClick={() => window.print()}
              disabled={!imoveis.length}
              className="h-10 bg-foreground px-5 font-display text-[10px] uppercase tracking-[0.22em] text-background disabled:opacity-40"
            >
              Salvar PDF
            </button>
          </div>
          <h1 className="font-display text-2xl">Apresentação para o cliente</h1>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void adicionar(codigos.split(/[\s,;]+/));
              setCodigos("");
            }}
          >
            <input
              value={codigos}
              onChange={(e) => setCodigos(e.target.value)}
              placeholder="Códigos dos imóveis (ex.: 4521, 3310)"
              className="h-10 min-w-0 flex-1 border border-border bg-background px-3 text-sm"
            />
            <button className="h-10 border border-foreground px-4 text-[11px] uppercase tracking-[0.18em]" disabled={buscando}>
              {buscando ? <Loader2 className="h-4 w-4 animate-spin" /> : "Adicionar"}
            </button>
          </form>
          {aviso && <p className="text-sm text-muted-foreground">{aviso}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <input value={cliente} onChange={(e) => setCliente(e.target.value)} placeholder="Nome do cliente" maxLength={40} className="h-10 border border-border bg-background px-3 text-sm" />
            <select value={unidadeId} onChange={(e) => setUnidadeId(e.target.value)} className="h-10 border border-border bg-background px-3 text-sm">
              {MAFUZ_UNITS.map((u) => (
                <option key={u.id} value={u.id}>Unidade {u.name}</option>
              ))}
            </select>
            <input value={corretor} onChange={(e) => setCorretor(e.target.value)} placeholder="Corretor responsável" maxLength={60} className="h-10 border border-border bg-background px-3 text-sm" />
            <input value={contato} onChange={(e) => setContato(e.target.value)} placeholder="WhatsApp do corretor" maxLength={20} className="h-10 border border-border bg-background px-3 text-sm" />
          </div>
          <textarea
            value={mensagem}
            onChange={(e) => setMensagem(e.target.value)}
            rows={3}
            maxLength={600}
            placeholder="Mensagem de abertura (opcional). Ex.: Separei estas opções a partir da nossa conversa sobre…"
            className="w-full border border-border bg-background p-3 text-sm"
          />
          <div className="flex flex-wrap gap-4 text-sm">
            {(
              [
                ["mapa", "Mapa"],
                ["galeria", "Galeria de fotos"],
                ["valores", "Condomínio e IPTU"],
                ["descricao", "Descrição"],
              ] as const
            ).map(([k, rot]) => (
              <label key={k} className="flex items-center gap-2">
                <input type="checkbox" checked={mostrar[k]} onChange={(e) => setMostrar((m) => ({ ...m, [k]: e.target.checked }))} />
                {rot}
              </label>
            ))}
          </div>
          {mostrar.mapa && !CHAVE_MAPA && <p className="text-xs text-muted-foreground">O mapa precisa da chave do Google Maps configurada no site.</p>}
          {imoveis.length > 0 && (
            <ol className="divide-y divide-border border border-border">
              {imoveis.map((p, i) => (
                <li key={p.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="w-5 text-muted-foreground">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{p.title} · cód. {codigoParaSelecao(p)}</span>
                  <button type="button" onClick={() => mover(i, -1)} aria-label="Subir"><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" onClick={() => mover(i, 1)} aria-label="Descer"><ArrowDown className="h-4 w-4" /></button>
                  <button type="button" onClick={() => setImoveis((l) => l.filter((x) => x.id !== p.id))} aria-label="Remover"><Trash2 className="h-4 w-4" /></button>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      {/* Documento */}
      <div className="py-8 print:py-0">
        {imoveis.length === 0 ? (
          <p className="no-print mx-auto max-w-[900px] px-4 text-sm text-muted-foreground">Adicione imóveis pelo código para montar a apresentação.</p>
        ) : (
          <>
            {/* Capa */}
            <section className="folha flex flex-col justify-between">
              <div className="flex items-center gap-3">
                <MafuzMonogram className="h-10 w-10" />
                <span className="font-display text-[11px] uppercase tracking-[0.32em]">Mafuz Imóveis de Luxo</span>
              </div>
              <div>
                <p className="rotulo">Seleção exclusiva</p>
                <h2 className="mt-4 font-display text-5xl font-light leading-tight">
                  {cliente ? <>Para {cliente.split(" ")[0]}</> : "Imóveis selecionados para você"}
                </h2>
                <p className="mt-6 max-w-[120mm] text-sm leading-relaxed text-[#55534e]">
                  {mensagem || `${imoveis.length} ${imoveis.length === 1 ? "imóvel escolhido" : "imóveis escolhidos"} a dedo pela equipe MAFUZ a partir do que você nos contou.`}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-6 border-t border-[#e6e3dc] pt-6 text-sm">
                <div>
                  <p className="rotulo">Seu corretor</p>
                  <p className="mt-2">{corretor || "Equipe MAFUZ"}</p>
                  {contato && <p className="text-[#55534e]">{contato}</p>}
                </div>
                <div>
                  <p className="rotulo">Data</p>
                  <p className="mt-2">{hoje}</p>
                </div>
              </div>
            </section>

            {/* Mapa */}
            {mapa && (
              <section className="folha">
                <p className="rotulo">Onde ficam</p>
                <h3 className="mt-3 font-display text-3xl font-light">Os imóveis no mapa</h3>
                <img src={mapa} alt="Mapa com os imóveis da seleção" className="mt-8 w-full border border-[#e6e3dc]" />
                <ol className="mt-6 grid grid-cols-2 gap-x-8 gap-y-2 text-sm">
                  {imoveis.map((p, i) => (
                    <li key={p.id}>
                      <b>{i + 1}.</b> {p.location} · {p.type}
                    </li>
                  ))}
                </ol>
                <p className="mt-4 text-[10px] text-[#8a877f]">Localização aproximada. O endereço exato é passado na visita.</p>
                <div className="rodape"><span>Mafuz Imóveis de Luxo</span><span>CRECI MG 7035</span></div>
              </section>
            )}

            {/* Um imóvel por página */}
            {imoveis.map((p, i) => (
              <section key={p.id} className="folha">
                <div className="flex items-baseline justify-between">
                  <p className="rotulo">{String(i + 1).padStart(2, "0")} · cód. {codigoParaSelecao(p)}</p>
                  <p className="rotulo">{p.listingType === "rent" ? "Locação" : "Venda"}</p>
                </div>
                {p.image && <img src={p.image} alt={p.title} className="mt-4 aspect-[16/9] w-full object-cover" />}
                <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="font-display text-2xl leading-snug">{p.title}</h3>
                    <p className="mt-1 text-sm text-[#55534e]">{[p.location, p.condoName].filter(Boolean).join(" · ")}</p>
                  </div>
                  <p className="font-display text-2xl">{brl(p.priceValue)}</p>
                </div>
                <dl className="mt-6 grid grid-cols-4 border-y border-[#e6e3dc] py-4 text-center text-sm">
                  {[
                    ["Área", p.area ? `${p.area} m²` : "·"],
                    ["Quartos", p.bedrooms || "·"],
                    ["Suítes", p.suites || "·"],
                    ["Vagas", p.garages || "·"],
                  ].map(([k, v]) => (
                    <div key={String(k)}>
                      <dt className="rotulo">{k}</dt>
                      <dd className="mt-1 font-display text-lg">{v}</dd>
                    </div>
                  ))}
                </dl>
                {mostrar.valores && (p.condominiumFee || p.iptu) ? (
                  <p className="mt-3 text-xs text-[#55534e]">
                    {p.condominiumFee ? `Condomínio ${brl(p.condominiumFee)}` : ""}
                    {p.condominiumFee && p.iptu ? " · " : ""}
                    {p.iptu ? `IPTU ${brl(p.iptu)}` : ""}
                  </p>
                ) : null}
                {mostrar.descricao && p.description && <p className="mt-5 text-[13px] leading-relaxed text-[#33322e]">{resumo(p.description)}</p>}
                {mostrar.galeria && p.images && p.images.length > 1 && (
                  <div className="mt-5 grid grid-cols-3 gap-2">
                    {p.images.slice(1, 4).map((src) => (
                      <img key={src} src={src} alt="" className="aspect-[4/3] w-full object-cover" />
                    ))}
                  </div>
                )}
                <p className="mt-5 text-[11px] text-[#55534e]">
                  Veja todas as fotos: {origem.replace(/^https?:\/\//, "")}/imovel/{p.id}
                  {p.virtualTour ? ` · Tour virtual: ${p.virtualTour}` : ""}
                </p>
                <div className="rodape"><span>Mafuz Imóveis de Luxo</span><span>{i + 1} de {imoveis.length}</span></div>
              </section>
            ))}

            {/* Contato */}
            <section className="folha flex flex-col justify-between">
              <div className="flex items-center gap-3">
                <MafuzMonogram className="h-10 w-10" />
                <span className="font-display text-[11px] uppercase tracking-[0.32em]">Mafuz Imóveis de Luxo</span>
              </div>
              <div>
                <p className="rotulo">Próximo passo</p>
                <h3 className="mt-4 font-display text-4xl font-light leading-tight">Vamos visitar?</h3>
                <p className="mt-5 max-w-[120mm] text-sm leading-relaxed text-[#55534e]">
                  Diga quais imóveis chamaram sua atenção e organizamos as visitas no melhor dia para você.
                </p>
                <div className="mt-10 grid grid-cols-2 gap-8 text-sm">
                  <div>
                    <p className="rotulo">Corretor</p>
                    <p className="mt-2">{corretor || "Equipe MAFUZ"}</p>
                    {contato && <p className="text-[#55534e]">{contato}</p>}
                  </div>
                  <div>
                    <p className="rotulo">Unidade {unidade.name}</p>
                    <p className="mt-2">{unidade.address}</p>
                    <p className="text-[#55534e]">{unidade.city}</p>
                    <p className="text-[#55534e]">{unidade.phoneDisplay}</p>
                  </div>
                </div>
              </div>
              <p className="text-[9px] leading-relaxed text-[#8a877f]">
                Valores e disponibilidade sujeitos a alteração sem aviso. Imagens ilustrativas do anúncio. CRECI MG 7035.
              </p>
            </section>
          </>
        )}
      </div>
    </div>
  );
};

export default ApresentacaoPage;
