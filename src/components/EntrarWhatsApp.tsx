import { useState } from "react";
import { ArrowRight, Loader2, Phone } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IconeWhatsApp } from "@/components/icones/IconesMafuz";
import { entrarComCodigo, favoritarNaArea, foneBonito, pedirCodigo, type DadosArea } from "@/lib/areaCliente";
import { formatPhoneBR, PHONE_MAX_LENGTH, PHONE_PLACEHOLDER } from "@/lib/phone";

/**
 * Entrada do cliente pelo WhatsApp: celular → código de 6 dígitos → área do
 * cliente. Sem senha e sem conta no site. Usado na tela de login (aba Cliente).
 */
const rotulo = "font-display text-[10px] uppercase tracking-[0.26em] text-muted-foreground";
const campo = "h-12 w-full border-0 border-b border-border bg-transparent px-0 pl-7 text-[15px] rounded-none focus-visible:ring-0 focus-visible:border-foreground transition-colors";

const EntrarWhatsApp = ({ salvar, onEntrou }: { salvar?: string | null; onEntrou: (d: DadosArea) => void }) => {
  const [telefone, setTelefone] = useState("");
  const [codigo, setCodigo] = useState("");
  const [etapa, setEtapa] = useState<"fone" | "codigo">("fone");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const enviarFone = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro("");
    if (telefone.replace(/\D/g, "").length < 10) return setErro("Informe o celular com DDD.");
    setEnviando(true);
    try {
      await pedirCodigo(telefone);
      setEtapa("codigo");
    } catch (x) {
      setErro(x instanceof Error ? x.message : "Não foi possível enviar o código.");
    } finally {
      setEnviando(false);
    }
  };

  const enviarCodigo = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    try {
      const d = await entrarComCodigo(telefone, codigo);
      if (salvar) {
        try {
          d.favoritos = await favoritarNaArea(salvar, "adicionar");
        } catch {
          /* segue sem salvar */
        }
      }
      onEntrou(d);
    } catch (x) {
      setErro(x instanceof Error ? x.message : "Código inválido.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Favoritos, alerta de imóveis novos e visitas marcadas com a Gabi. Sem senha: você recebe um código no seu WhatsApp.
      </p>
      {salvar && <p className="mt-4 border-l-2 border-foreground pl-3 text-sm">Entre para salvar o imóvel que você escolheu.</p>}
      {etapa === "fone" ? (
        <form onSubmit={enviarFone} className="mt-8 space-y-6" noValidate>
          <div>
            <Label htmlFor="cliente-telefone" className={rotulo}>
              Celular com DDD
            </Label>
            <div className="relative">
              <Phone className="absolute left-0 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} />
              <Input
                id="cliente-telefone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                maxLength={PHONE_MAX_LENGTH}
                value={telefone}
                onChange={(e) => setTelefone(formatPhoneBR(e.target.value))}
                className={campo}
                placeholder={PHONE_PLACEHOLDER}
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={enviando}
            className="group flex h-14 w-full items-center justify-center gap-3 bg-foreground font-display text-[11px] uppercase tracking-[0.26em] text-background transition-colors hover:bg-graphite disabled:opacity-60"
          >
            {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <IconeWhatsApp size={16} />}
            {enviando ? "Enviando" : "Receber código no WhatsApp"}
          </button>
        </form>
      ) : (
        <form onSubmit={enviarCodigo} className="mt-8 space-y-6" noValidate>
          <p className="text-sm text-muted-foreground">Enviamos um código para {foneBonito(telefone)}. Ele vale por 10 minutos.</p>
          <div>
            <Label htmlFor="cliente-codigo" className={rotulo}>
              Código de 6 dígitos
            </Label>
            <Input
              id="cliente-codigo"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className="h-14 w-full rounded-none border-0 border-b border-border bg-transparent px-0 text-center font-display text-2xl tracking-[0.5em] tabular-nums focus-visible:border-foreground focus-visible:ring-0"
            />
          </div>
          <button
            type="submit"
            disabled={enviando || codigo.length !== 6}
            className="group flex h-14 w-full items-center justify-center gap-3 bg-foreground font-display text-[11px] uppercase tracking-[0.26em] text-background transition-colors hover:bg-graphite disabled:opacity-60"
          >
            {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : "Entrar"}
            {!enviando && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
          </button>
          <button type="button" onClick={() => setEtapa("fone")} className={`${rotulo} w-full text-center hover:text-foreground`}>
            Trocar número ou reenviar
          </button>
        </form>
      )}
      {erro && (
        <p className="mt-4 text-sm text-destructive" role="alert">
          {erro}
        </p>
      )}
    </div>
  );
};

export default EntrarWhatsApp;
