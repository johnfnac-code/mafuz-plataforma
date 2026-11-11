"use client";

import { useEffect, useRef } from "react";
import { motion, useAnimationFrame, useMotionValue } from "framer-motion";

export interface RulerItem {
  id: number | string;
  title: string;
  hint?: string;
}

const RulerLines = ({ totalLines = 80 }: { totalLines?: number }) => {
  const lines = [] as JSX.Element[];
  for (let i = 0; i < totalLines; i++) {
    const isFifth = i % 5 === 0;
    const isTenth = i % 10 === 0;
    let height = "h-2";
    let opacity = "opacity-30";
    if (isTenth) {
      height = "h-5";
      opacity = "opacity-80";
    } else if (isFifth) {
      height = "h-3";
      opacity = "opacity-50";
    }
    lines.push(
      <div
        key={i}
        className={`w-px bg-foreground ${height} ${opacity}`}
        style={{ flex: "0 0 auto" }}
      />
    );
  }
  return (
    <div className="flex items-end justify-between w-full h-5">
      {lines}
    </div>
  );
};

const ITEM_WIDTH = 460; // wider slot prevents overlap of long titles
const SPEED = 34; // px per second

export function RulerCarousel({ items }: { items: RulerItem[] }) {
  // Triple the list for seamless infinite scroll
  const tripled = [...items, ...items, ...items];
  const x = useMotionValue(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(false);

  // Use one full set width as the loop length
  const loopWidth = items.length * ITEM_WIDTH;

  useAnimationFrame((_, delta) => {
    if (pausedRef.current) return;
    const dx = (SPEED * delta) / 1000;
    let next = x.get() - dx;
    if (next <= -loopWidth) next += loopWidth;
    x.set(next);
  });

  // Start centered on the middle copy for symmetry
  useEffect(() => {
    x.set(-loopWidth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="relative w-full overflow-hidden select-none"
      onMouseEnter={() => (pausedRef.current = true)}
      onMouseLeave={() => (pausedRef.current = false)}
      onTouchStart={() => (pausedRef.current = true)}
      onTouchEnd={() => (pausedRef.current = false)}
    >
      {/* edge fades */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-24 md:w-40 bg-gradient-to-r from-background to-transparent z-10" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-24 md:w-40 bg-gradient-to-l from-background to-transparent z-10" />

      {/* top ruler */}
      <div className="px-1 mb-3">
        <RulerLines totalLines={90} />
      </div>

      {/* track */}
      <motion.div
        ref={trackRef}
        style={{ x }}
        className="flex items-center"
      >
        {tripled.map((item, i) => (
          <div
            key={`${item.id}-${i}`}
            className="shrink-0 flex flex-col items-center justify-center text-center px-10"
            style={{ width: ITEM_WIDTH }}
          >
            <p className="font-display text-lg md:text-xl lg:text-[22px] font-medium text-foreground tracking-tight whitespace-nowrap">
              {item.title}
            </p>
          </div>
        ))}
      </motion.div>

      {/* bottom ruler (mirrored) */}
      <div className="px-1 mt-3 rotate-180">
        <RulerLines totalLines={90} />
      </div>

      {/* center indicator */}
      <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-px h-full bg-[hsl(40,5%,55%)]/40" />
    </div>
  );
}

export default RulerCarousel;