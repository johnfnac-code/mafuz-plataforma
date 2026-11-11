/**
 * Carregador sob demanda do Maps JavaScript API.
 *
 * O mundo 3D só precisa do Maps JS para dois recursos opcionais — Geocoder e
 * Street View — então o script não entra no boot: ele é injetado na primeira vez
 * que alguém busca um endereço ou abre o PiP. Se outra parte do site (o
 * `@vis.gl/react-google-maps` do mapa 2D) já carregou a lib, reaproveitamos.
 */

import { getMapsApiKey } from "../config";

let loader: Promise<typeof google.maps> | null = null;

const CALLBACK_NAME = "__wsWorld3dMapsReady";

export const isMapsLoaded = (): boolean =>
  typeof window !== "undefined" && Boolean(window.google?.maps?.Geocoder);

export const loadGoogleMapsJs = (): Promise<typeof google.maps> => {
  if (isMapsLoaded()) return Promise.resolve(window.google.maps);
  if (loader) return loader;

  const key = getMapsApiKey();
  if (!key) return Promise.reject(new Error("VITE_GOOGLE_MAPS_API_KEY ausente"));

  loader = new Promise((resolve, reject) => {
    // O vis.gl pode estar carregando o mesmo script agora; nesse caso `google.maps`
    // aparece sem que o nosso callback dispare. Um poll curto cobre esse caso.
    const poll = window.setInterval(() => {
      if (isMapsLoaded()) {
        window.clearInterval(poll);
        resolve(window.google.maps);
      }
    }, 250);

    (window as unknown as Record<string, unknown>)[CALLBACK_NAME] = () => {
      window.clearInterval(poll);
      resolve(window.google.maps);
    };

    const script = document.createElement("script");
    script.src =
      `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}` +
      `&v=weekly&loading=async&language=pt-BR&region=BR&callback=${CALLBACK_NAME}`;
    script.async = true;
    script.onerror = () => {
      window.clearInterval(poll);
      loader = null;
      reject(new Error("Falha ao carregar o Maps JavaScript API"));
    };
    document.head.appendChild(script);
  });

  return loader;
};
