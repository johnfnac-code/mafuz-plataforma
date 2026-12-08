import { lazy, Suspense, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import StudioFotos from "@/components/dashboard/StudioFotos";

const MafuzStudio = lazy(() => import("@/components/studio/MafuzStudio"));

/**
 * Aba Studio do painel: o MAFUZ Studio (fluxo do WS Studio: imagem, vídeo,
 * tour 360 e tour 3D) e, ao lado, o aprimoramento de fotos em lote do estoque.
 */
export default function StudioPainel() {
  const [aba, setAba] = useState<"studio" | "lote">("studio");
  return (
    <div className="space-y-5">
      <div className="inline-flex border border-border" role="tablist" aria-label="Studio">
        {([["studio", "Criar"], ["lote", "Fotos do estoque em lote"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={aba === k} onClick={() => setAba(k)}
            className={`px-4 py-2.5 font-display text-[10px] uppercase tracking-[0.2em] transition-colors ${aba === k ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>
            {l}
          </button>
        ))}
      </div>
      {aba === "studio"
        ? <Suspense fallback={<Skeleton className="h-[520px] w-full rounded-[32px]" />}><MafuzStudio /></Suspense>
        : <StudioFotos />}
    </div>
  );
}
