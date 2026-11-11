import "@testing-library/jest-dom";

/**
 * O jsdom não implementa IntersectionObserver, e o framer-motion usa isso em
 * `whileInView` — que é como boa parte dos componentes deste projeto anima ao
 * entrar na viewport. Sem o stub, qualquer teste que renderize um desses
 * quebra com "IntersectionObserver is not defined", num stack de dentro da
 * biblioteca que não diz o que fazer.
 *
 * O stub reporta o elemento como VISÍVEL: em teste, o que interessa é o estado
 * final do componente, não a animação de entrada.
 */
class IntersectionObserverStub implements IntersectionObserver {
  readonly root: Element | Document | null = null;
  readonly rootMargin: string = "";
  readonly thresholds: ReadonlyArray<number> = [];

  constructor(private readonly cb: IntersectionObserverCallback) {}

  observe(alvo: Element): void {
    this.cb(
      [{ isIntersecting: true, target: alvo } as IntersectionObserverEntry],
      this,
    );
  }
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

Object.defineProperty(window, "IntersectionObserver", {
  writable: true,
  configurable: true,
  value: IntersectionObserverStub,
});
Object.defineProperty(globalThis, "IntersectionObserver", {
  writable: true,
  configurable: true,
  value: IntersectionObserverStub,
});

/**
 * Mesma história do IntersectionObserver, outro observer: o jsdom não implementa
 * ResizeObserver, e o Radix usa isso em qualquer componente que meça o próprio
 * tamanho — Slider, entre outros. Sem o stub, renderizar a calculadora quebra
 * com "ResizeObserver is not defined" vindo de dentro do @radix-ui.
 *
 * Não reporta medida nenhuma: em jsdom todo elemento tem tamanho zero, e o que
 * os testes verificam é o estado do componente, não o layout.
 */
class ResizeObserverStub implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

Object.defineProperty(window, "ResizeObserver", {
  writable: true,
  configurable: true,
  value: ResizeObserverStub,
});
Object.defineProperty(globalThis, "ResizeObserver", {
  writable: true,
  configurable: true,
  value: ResizeObserverStub,
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

/**
 * O jsdom não implementa `PointerEvent` nem a captura de ponteiro.
 *
 * Sem isto, `fireEvent.pointerDown(el, { clientX, clientY })` cria um `Event`
 * genérico: React monta o evento sintético e `pointerId`, `clientX` e `clientY`
 * chegam TODOS como `undefined`. O teste roda, o componente recebe o toque e não
 * tem como saber de onde — e uma asserção sobre coordenada passa a medir o nada.
 *
 * Foi o que apareceu ao testar o joystick de toque (item 88), que é feito
 * inteiro de coordenada de dedo. `PointerEvent` estendendo `MouseEvent` resolve:
 * o MouseEvent do jsdom já carrega `clientX`/`clientY`, e só falta o `pointerId`.
 *
 * `setPointerCapture` como no-op no protótipo: o componente CHAMA a captura (é o
 * que faz o dedo continuar comandando depois de sair do controle), e sem o método
 * o clique quebra com TypeError antes de qualquer asserção.
 */
if (typeof window !== "undefined" && !("PointerEvent" in window)) {
  class PointerEventStub extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    readonly isPrimary: boolean;
    readonly pressure: number;

    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 0;
      this.pointerType = params.pointerType ?? "mouse";
      this.isPrimary = params.isPrimary ?? true;
      this.pressure = params.pressure ?? 0;
    }
  }

  Object.defineProperty(window, "PointerEvent", {
    writable: true,
    configurable: true,
    value: PointerEventStub,
  });
  Object.defineProperty(globalThis, "PointerEvent", {
    writable: true,
    configurable: true,
    value: PointerEventStub,
  });
}

for (const metodo of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const) {
  if (typeof Element !== "undefined" && !(metodo in Element.prototype)) {
    Object.defineProperty(Element.prototype, metodo, {
      writable: true,
      configurable: true,
      value: () => undefined,
    });
  }
}
