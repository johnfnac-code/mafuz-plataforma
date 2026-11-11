/**
 * Sobreposições de tela cheia: carregamento, erro de tiles e boas-vindas.
 */

import { Link } from "react-router-dom";
import { AlertTriangle, Loader2 } from "lucide-react";

import { HudButton } from "./primitives";

const Backdrop = ({ children }: { children: React.ReactNode }) => (
  <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#080c11]/90 p-6 text-center text-[#dfe9f2]">
    <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#101823] p-7">
      {children}
    </div>
  </div>
);

export const LoadingOverlay = () => (
  <Backdrop>
    <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin text-[#8c8a85]" />
    <p className="font-display text-base text-white">Carregando o mundo real…</p>
    <p className="mt-1.5 text-[11.5px] text-[#7d94a8]">
      os primeiros tiles podem levar alguns segundos
    </p>
  </Backdrop>
);

export const ErrorOverlay = ({ message }: { message: string }) => (
  <Backdrop>
    <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-[#8c8a85]" aria-hidden />
    <p className="font-display text-base text-white">O mundo 3D não conseguiu iniciar</p>
    <p className="mt-2 text-left text-[12px] leading-relaxed text-[#9fb3c4]">{message}</p>
    <div className="mt-5 flex justify-center gap-2">
      <HudButton variant="gold" onClick={() => window.location.reload()}>
        Tentar novamente
      </HudButton>
      <Link to="/buscar">
        <HudButton>Voltar ao mapa 2D</HudButton>
      </Link>
    </div>
  </Backdrop>
);

export const OnboardingOverlay = ({ onDismiss }: { onDismiss: () => void }) => (
  <Backdrop>
    <p className="font-display text-lg text-white">Bem-vindo ao Mundo Real 3D</p>
    <ul className="my-4 space-y-2 text-left text-[13px] leading-relaxed text-[#c9d9e6]">
      <li>
        <Key>arrastar</Key> orbita · <Key>roda</Key> dá zoom · <Key>W A S D</Key> voa
      </li>
      <li>
        <Key>Shift</Key> turbo · <Key>E</Key>/<Key>Q</Key> sobe e desce · <Key>F</Key> voo livre
      </li>
      <li>
        <Key>R</Key> anda na rua em 1ª pessoa, colado no terreno real
      </li>
      <li>
        Clique nos <b className="text-[#8c8a85]">pins dourados</b> para abrir um imóvel — e entre
        nele em 1ª pessoa
      </li>
    </ul>
    <HudButton variant="gold" onClick={onDismiss}>
      Começar a explorar
    </HudButton>
  </Backdrop>
);

const Key = ({ children }: { children: React.ReactNode }) => (
  <kbd className="rounded border border-white/12 bg-white/5 px-1.5 py-0.5 font-sans text-[11.5px] text-[#8c8a85]">
    {children}
  </kbd>
);
