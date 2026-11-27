/**
 * Corretor monta uma seleção para o cliente a partir da página do imóvel:
 * o imóvel aberto + os semelhantes que ele marcar. Gera o link de /selecao
 * (página sem login, fora do Google) e abre o WhatsApp com a mensagem pronta.
 *
 * Só aparece para a equipe (corretor, imobiliária, administração).
 */
import { useMemo, useState } from "react";
import { Check, Copy, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import type { Property } from "@/data/properties";
import { linkSelecao, linkWhatsApp, mensagemSelecao } from "@/lib/selecaoCliente";

interface Props {
  atual: Property;
  semelhantes: Property[];
  selecionados: Set<string>;
  onAlternar: (id: string) => void;
  onFechar: () => void;
}

export const MontarSelecao = ({ atual, semelhantes, selecionados, onFechar }: Props) => {
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const escolhidos = useMemo(
    () => [atual, ...semelhantes.filter((p) => selecionados.has(p.id))],
    [atual, semelhantes, selecionados],
  );
  const origem = typeof window !== "undefined" ? window.location.origin : "https://mafuzimoveisdeluxo.com";
  const link = linkSelecao(origem, escolhidos, { nome, titulo: nome ? `Seleção para ${nome.split(" ")[0]}` : undefined });
  const texto = mensagemSelecao(link, nome, escolhidos.length);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: "Link copiado", description: "Cole na conversa com o cliente." });
    } catch {
      toast({ title: "Não deu para copiar", description: link });
    }
  };

  return (
    <div className="mb-8 border border-border bg-card p-4 md:p-5" role="region" aria-label="Montar seleção para o cliente">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Enviar ao cliente</p>
          <p className="mt-1 text-sm text-foreground">
            {escolhidos.length} {escolhidos.length === 1 ? "imóvel" : "imóveis"} na seleção: este e os semelhantes que você marcar abaixo.
          </p>
        </div>
        <Button variant="ghost" size="icon" onClick={onFechar} aria-label="Fechar">
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do cliente (opcional)" maxLength={40} />
        <Input value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="WhatsApp do cliente com DDD (opcional)" inputMode="tel" maxLength={20} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button asChild>
          <a href={linkWhatsApp(texto, telefone)} target="_blank" rel="noopener noreferrer">
            <Send className="mr-2 h-4 w-4" /> Enviar no WhatsApp
          </a>
        </Button>
        <Button variant="outline" onClick={copiar}>
          <Copy className="mr-2 h-4 w-4" /> Copiar link
        </Button>
        <Button variant="ghost" asChild>
          <a href={link} target="_blank" rel="noopener noreferrer">Ver como o cliente vê</a>
        </Button>
        <Button variant="ghost" asChild>
          <a href={`/painel/apresentacao?${new URL(link).searchParams.toString()}`} target="_blank" rel="noopener noreferrer">Montar apresentação em PDF</a>
        </Button>
      </div>
    </div>
  );
};

/** Marcador por cima do card do semelhante, no modo de seleção. */
export const MarcadorSelecao = ({ marcado, onClick }: { marcado: boolean; onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={marcado}
    aria-label={marcado ? "Tirar da seleção" : "Incluir na seleção"}
    className={`absolute right-3 top-3 z-20 flex h-9 w-9 items-center justify-center border transition-colors ${
      marcado ? "border-foreground bg-foreground text-background" : "border-border bg-background/90 text-foreground"
    }`}
  >
    {marcado ? <Check className="h-4 w-4" /> : <span className="text-lg leading-none">+</span>}
  </button>
);

export default MontarSelecao;
