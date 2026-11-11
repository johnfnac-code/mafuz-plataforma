/**
 * Abre Termos de Uso / Política de Privacidade por cima do formulário.
 *
 * O aceite era um checkbox com o texto "Aceito os termos de uso" e nenhum
 * caminho para lê-los: a pessoa concordava com um documento que não tinha como
 * abrir sem sair do cadastro (e perder o que já preencheu). O diálogo resolve
 * sem tirar ninguém do lugar — e lê do mesmo `INSTITUTIONAL_DOCS` que a página
 * pública, então o que se aceita é o que está publicado.
 */

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { INSTITUTIONAL_DOCS, type InstitutionalDocId } from "@/data/institutional";

interface LegalDocLinkProps {
  doc: InstitutionalDocId;
  /** Texto do link. Por padrão, o título do documento. */
  children?: React.ReactNode;
}

/**
 * Link em linha que abre o documento num diálogo. Usado dentro do próprio
 * rótulo do checkbox de aceite — `type="button"` e `stopPropagation` para que
 * clicar no link não marque/desmarque a caixa por tabela.
 */
export const LegalDocLink = ({ doc, children }: LegalDocLinkProps) => {
  const [open, setOpen] = useState(false);
  const data = INSTITUTIONAL_DOCS[doc];

  return (
    <>
      <button
        type="button"
        onClick={e => { e.preventDefault(); e.stopPropagation(); setOpen(true); }}
        className="underline underline-offset-2 text-foreground/80 hover:text-primary transition-colors"
      >
        {children ?? data.title}
      </button>
      <LegalDocDialog doc={doc} open={open} onOpenChange={setOpen} />
    </>
  );
};

interface LegalDocDialogProps {
  doc: InstitutionalDocId;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const LegalDocDialog = ({ doc, open, onOpenChange }: LegalDocDialogProps) => {
  const data = INSTITUTIONAL_DOCS[doc];
  const Icon = data.icon;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader className="shrink-0">
          <DialogTitle className="font-display text-xl flex items-center gap-2">
            <Icon className="w-4 h-4 text-primary shrink-0" />
            {data.title}
          </DialogTitle>
          <DialogDescription className="text-xs">{data.subtitle}</DialogDescription>
        </DialogHeader>

        <article className="overflow-y-auto space-y-5 pr-1 -mr-1">
          {data.sections.map((s, i) => (
            <section key={i} className="space-y-1.5">
              <h3 className="font-display text-sm font-semibold text-foreground">{s.h}</h3>
              <p className="text-[13px] leading-relaxed text-muted-foreground">{s.p}</p>
            </section>
          ))}
        </article>
      </DialogContent>
    </Dialog>
  );
};

export default LegalDocDialog;
