import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { CONTACT } from "@/lib/contact";
import { GABI_BASE } from "@/lib/gabiApi";
import { MafuzMonogram } from "@/components/BrandLogo";
import fotoCasa from "@/assets/hero-mafuz.jpg";
import { IconeInstagram, IconePlay, IconeSeta } from "@/components/icones/IconesMafuz";

/**
 * Vídeos das casas direto do Instagram da MAFUZ (@mafuzimoveisdeluxo).
 * O servidor da Gabi busca os posts pela API do Instagram e guarda por 30 min.
 * Sem token configurado, a seção vira um convite elegante para o perfil.
 */
type Post = { id: string; tipo: "video" | "imagem" | "album"; midia: string; capa: string; link: string; legenda: string };

const PERFIL = "@mafuzimoveisdeluxo";

const CartaoVideo = ({ p }: { p: Post }) => {
  const video = useRef<HTMLVideoElement>(null);
  const tocar = () => video.current?.play().catch(() => {});
  const parar = () => {
    if (!video.current) return;
    video.current.pause();
    video.current.currentTime = 0;
  };
  return (
    <a
      href={p.link}
      target="_blank"
      rel="noopener noreferrer"
      onMouseEnter={tocar}
      onMouseLeave={parar}
      onFocus={tocar}
      onBlur={parar}
      data-cursor="ver"
      className="group relative block aspect-[9/16] w-[62vw] max-w-[260px] shrink-0 snap-start overflow-hidden bg-stone sm:w-[36vw] lg:w-[240px]"
    >
      {p.tipo === "video" ? (
        <video ref={video} src={p.midia} poster={p.capa || undefined} muted loop playsInline preload="none" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <img src={p.capa || p.midia} alt={p.legenda || "Imóvel da MAFUZ no Instagram"} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      )}
      <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
      {p.tipo === "video" && (
        <span className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center bg-black/40 text-white backdrop-blur-sm transition-opacity group-hover:opacity-0">
          <IconePlay size={13} />
        </span>
      )}
      {p.legenda && <span className="absolute inset-x-0 bottom-0 line-clamp-2 p-4 text-[13px] leading-snug text-white">{p.legenda}</span>}
    </a>
  );
};

const InstagramMafuz = ({ titulo = "As casas em movimento." }: { titulo?: string }) => {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const secao = useRef<HTMLElement>(null);
  const [perto, setPerto] = useState(false);

  useEffect(() => {
    const el = secao.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setPerto(true);
      return;
    }
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && setPerto(true), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!perto) return;
    if (!GABI_BASE) {
      setPosts([]);
      return;
    }
    fetch(`${GABI_BASE}/site/instagram`)
      .then((r) => (r.ok ? r.json() : { itens: [] }))
      .then((d) => setPosts(((d.itens || []) as Post[]).filter((p) => p.midia).slice(0, 12)))
      .catch(() => setPosts([]));
  }, [perto]);

  const perfil = CONTACT.social.instagram || "https://www.instagram.com/mafuzimoveisdeluxo/";
  const temPosts = !!posts && posts.length > 0;

  return (
    <section ref={secao} className="overflow-hidden bg-background py-20 md:py-28">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-8 px-4 md:flex-row md:items-end md:justify-between md:px-8 lg:px-12">
        <div>
          <div className="flex items-center gap-3 text-muted-foreground">
            <MafuzMonogram className="h-3.5 w-3.5" strokeWidth={7} />
            <span className="font-display text-[10px] uppercase tracking-[0.32em] md:text-[11px]">Instagram · {PERFIL}</span>
          </div>
          <motion.h2
            initial={{ opacity: 0, y: 16, filter: "blur(6px)" }}
            whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            viewport={{ once: true }}
            transition={{ duration: 0.9 }}
            className="mt-5 font-italico text-4xl italic leading-[1.05] md:text-6xl"
          >
            {titulo}
          </motion.h2>
        </div>
        <a
          href={perfil}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-12 items-center gap-3 self-start border border-foreground/30 px-6 font-display text-[11px] uppercase tracking-[0.22em] transition-colors hover:bg-foreground hover:text-background md:self-auto"
        >
          <IconeInstagram size={16} /> Seguir no Instagram <IconeSeta size={14} />
        </a>
      </div>

      {temPosts ? (
        <div className="mt-12 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 scrollbar-hide md:px-8 lg:px-[max(3rem,calc((100vw_-_1440px)/2_+_3rem))]">
          {posts!.map((p) => (
            <CartaoVideo key={p.id} p={p} />
          ))}
        </div>
      ) : (
        <div className="mx-auto mt-12 max-w-[1440px] px-4 md:px-8 lg:px-12">
          <a
            href={perfil}
            target="_blank"
            rel="noopener noreferrer"
            data-cursor="ver"
            className="group relative isolate flex min-h-[340px] flex-col justify-end overflow-hidden bg-ink p-8 text-paper md:min-h-[420px] md:p-14"
            aria-label={`Abrir o Instagram ${PERFIL}`}
          >
            <img src={fotoCasa} alt="" aria-hidden className="absolute inset-0 -z-10 h-full w-full object-cover opacity-40 transition-transform duration-[2000ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105" />
            <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-ink via-ink/60 to-ink/10" />
            <span className="absolute right-8 top-8 flex h-14 w-14 items-center justify-center border border-white/30 transition-colors group-hover:bg-white group-hover:text-ink md:right-14 md:top-14">
              <IconePlay size={18} />
            </span>
            <span className="font-display text-[10px] uppercase tracking-[0.34em] text-white/60">Reels · tours em vídeo</span>
            <span className="mt-4 font-italico text-4xl italic leading-none md:text-7xl">{PERFIL}</span>
            <span className="mt-5 max-w-lg text-[15px] leading-relaxed text-white/70">
              Cada casa nova da carteira ganha um tour em vídeo. Acompanhe no Instagram e fale com a Gabi quando uma delas chamar sua atenção.
            </span>
          </a>
        </div>
      )}
    </section>
  );
};

export default InstagramMafuz;
