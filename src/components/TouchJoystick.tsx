/**
 * Joystick de toque para as experiências 3D (itens 88 e 89).
 *
 * Fica no canto inferior ESQUERDO por dois motivos, e nenhum é estético: a mão
 * dominante da maioria segura o telefone pela direita e usa o polegar direito
 * para tocar a tela — o esquerdo fica livre e apoiado justamente ali; e o canto
 * direito é onde vivem os botões de modo e de fechar, que não podem competir com
 * o dedo que está andando.
 *
 * O toque é capturado por `pointer` com `setPointerCapture`: sem a captura, o
 * dedo que sai do círculo desenhado deixa de enviar eventos e a câmera trava
 * andando — o dedo escapa do desenho a cada uso, não é caso de borda.
 *
 * `touch-action: none` é obrigatório. Sem isso o navegador interpreta o arrasto
 * como rolagem/zoom da página e engole os eventos no meio do movimento.
 *
 * A matemática mora em `@/lib/joystick`. Aqui é só entrada e desenho.
 */

import { useCallback, useRef, useState } from "react";

import {
  JOYSTICK_RADIUS,
  NEUTRO,
  joystickKnob,
  joystickVector,
  type JoystickVector,
} from "@/lib/joystick";
import { cn } from "@/lib/utils";

interface Props {
  /**
   * Chamado a cada mudança do vetor, incluindo o zero da soltura.
   *
   * Recebe o vetor inteiro e não só as teclas: quem consome decide se usa a
   * intensidade ou se reduz a on/off.
   */
  onChange: (v: JoystickVector) => void;
  /** Raio útil em px. O padrão é o alcance do polegar sem soltar o aparelho. */
  raio?: number;
  /** Rótulo acessível — o controle é um alvo de toque sem texto. */
  label?: string;
  className?: string;
}

export const TouchJoystick = ({
  onChange,
  raio = JOYSTICK_RADIUS,
  label = "Controle de movimento",
  className,
}: Props) => {
  const baseRef = useRef<HTMLDivElement>(null);
  const pointerId = useRef<number | null>(null);
  const centro = useRef({ x: 0, y: 0 });
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [ativo, setAtivo] = useState(false);

  const aplicar = useCallback(
    (clientX: number, clientY: number) => {
      const dx = clientX - centro.current.x;
      const dy = clientY - centro.current.y;
      setKnob(joystickKnob(dx, dy, raio));
      onChange(joystickVector(dx, dy, raio));
    },
    [onChange, raio],
  );

  const soltar = useCallback(() => {
    pointerId.current = null;
    setAtivo(false);
    setKnob({ x: 0, y: 0 });
    /* O zero na soltura é o evento mais importante: sem ele a câmera continua
       andando para sempre depois de a pessoa tirar o dedo. */
    onChange(NEUTRO);
  }, [onChange]);

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label={label}
      /* `touchAction: "none"` no estilo, não só na classe: é comportamento, e um
         `@apply` perdido no CSS reintroduziria a rolagem no meio do arrasto. */
      style={{ touchAction: "none", width: raio * 2, height: raio * 2 }}
      className={cn(
        "relative select-none rounded-full border border-white/25 bg-black/35 backdrop-blur-sm",
        "transition-opacity duration-200",
        ativo ? "opacity-100" : "opacity-70",
        className,
      )}
      onPointerDown={(e) => {
        if (pointerId.current !== null) return;
        const r = baseRef.current?.getBoundingClientRect();
        if (!r) return;
        /* O centro é medido no toque, não na montagem: a camada 3D entra e sai em
           tela cheia e o retângulo muda de lugar sem remontar o componente. */
        centro.current = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        pointerId.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        setAtivo(true);
        aplicar(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerId.current !== e.pointerId) return;
        aplicar(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerId.current !== e.pointerId) return;
        soltar();
      }}
      /* `pointercancel` chega quando o sistema toma o toque (chamada, gesto do
         sistema, aba trocando). Sem tratar, a câmera fica andando sozinha. */
      onPointerCancel={(e) => {
        if (pointerId.current !== e.pointerId) return;
        soltar();
      }}
      onLostPointerCapture={() => {
        if (pointerId.current !== null) soltar();
      }}
    >
      {/* Cruz de orientação: diz que o controle é direcional antes do primeiro
          toque, sem ocupar espaço com texto. */}
      <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <span className="h-px w-1/2 bg-white/15" />
      </span>
      <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <span className="h-1/2 w-px bg-white/15" />
      </span>

      <span
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 rounded-full bg-white/85 shadow-lg"
        style={{
          width: raio * 0.72,
          height: raio * 0.72,
          /* `translate3d` e não `left/top`: o bastão se move a cada frame de
             toque, e mudar geometria força layout — o 3D perde quadros por isso. */
          transform: `translate3d(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px), 0)`,
        }}
      />
    </div>
  );
};

export default TouchJoystick;
