import { useEffect, useState } from "react";
/** true quando o tema escuro está ativo (classe `dark` no html). */
export const useDark = () => {
  const get = () => typeof document !== "undefined" && !!document.querySelector("html.dark, .theme-invert");
  const [d, setD] = useState(get);
  useEffect(() => {
    const mo = new MutationObserver(() => setD(get()));
    mo.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return d;
};
