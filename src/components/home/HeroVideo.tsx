import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { mediaUrl } from "@/lib/media";
import poster from "@/assets/hero-mafuz.jpg";

/**
 * Abertura da home: o filme em tela cheia e as três frases da casa, trocando
 * devagar com desfoque. Nada de botões nem textos de apoio: a busca vem logo
 * abaixo, subindo sobre o vídeo.
 *
 * O vídeo tenta, em ordem: VITE_HERO_VIDEO_URL, /hero-mafuz.mp4 (servido pelo
 * próprio site) e a cópia no storage. O navegador usa o primeiro que abrir.
 */
const FRASES = ["Mais do que vender imóveis.", "Nós interpretamos desejos.", "Um cardápio de sonhos."];

const FONTES = [
  import.meta.env.VITE_HERO_VIDEO_URL as string | undefined,
  import.meta.env.VITE_ROUTER === "hash" ? undefined : "/hero-mafuz.mp4",
  mediaUrl("videos/tour3d-mock.mp4"),
].filter(Boolean) as string[];

const HeroVideo = () => {
  const reduce = useReducedMotion();
  const [frase, setFrase] = useState(0);
  const secao = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: secao, offset: ["start start", "end start"] });
  const escala = useTransform(scrollYProgress, [0, 1], [1, reduce ? 1 : 1.12]);
  const opacidadeTexto = useTransform(scrollYProgress, [0, 0.5], [1, 0]);
  const subida = useTransform(scrollYProgress, [0, 0.5], [0, reduce ? 0 : -60]);

  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setFrase((i) => (i + 1) % FRASES.length), 4200);
    return () => clearInterval(t);
  }, [reduce]);

  return (
    <section
      ref={secao}
      className="relative isolate h-[100svh] min-h-[560px] max-h-[1080px] overflow-hidden bg-ink text-white"
    >
      <motion.div style={{ scale: escala }} className="absolute inset-0 -z-20">
        <video className="h-full w-full object-cover" poster={poster} autoPlay muted loop playsInline preload="auto" aria-hidden>
          {FONTES.map((src) => (
            <source key={src} src={src} type="video/mp4" />
          ))}
        </video>
      </motion.div>

      {/* Véu: escurece o topo (menu) e a base (onde a busca encosta); o meio fica limpo */}
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(10,10,9,0.62)_0%,rgba(10,10,9,0.28)_28%,rgba(10,10,9,0.06)_52%,rgba(10,10,9,0.6)_100%)]" />

      {/* Frases no alto do filme, logo abaixo do menu */}
      <motion.div
        style={{ opacity: opacidadeTexto, y: subida }}
        className="absolute inset-x-0 top-[104px] flex justify-center px-6 text-center md:top-[132px]"
      >
        <div className="relative flex h-[4.5rem] w-full items-start justify-center sm:h-24 lg:h-28">
          <AnimatePresence mode="wait">
            <motion.h1
              key={frase}
              initial={{ opacity: 0, y: 14, filter: "blur(10px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -14, filter: "blur(10px)" }}
              transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
              className="absolute max-w-[16ch] font-italico text-[2.6rem] font-light italic leading-[1.02] tracking-[0.005em] text-white [text-shadow:0_2px_24px_rgba(0,0,0,0.25)] [text-wrap:balance] sm:max-w-none sm:text-6xl lg:text-7xl xl:text-[5.2rem]"
            >
              {FRASES[frase]}
            </motion.h1>
          </AnimatePresence>
        </div>
      </motion.div>
    </section>
  );
};

export default HeroVideo;
