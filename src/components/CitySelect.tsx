/**
 * Seletor de cidade com busca — substitui os `<select>` de três opções
 * ("Belo Horizonte", "Nova Lima", "Outra") espalhados pelo cadastro.
 *
 * Regra central: o valor só sai daqui se for um município do IBGE. O input é
 * de texto (é assim que se busca entre 5.571 nomes), mas texto solto não vira
 * seleção — enquanto nada foi escolhido, `onChange` recebe null e o formulário
 * sabe que a cidade ainda não está definida. Sair do campo com texto pendente
 * limpa o que foi digitado, para não dar a impressão de cidade preenchida.
 *
 * Teclado: ↑/↓ percorrem, Enter confirma, Esc fecha. Sem isso o campo fica
 * inutilizável para quem preenche cadastro sem tirar a mão do teclado.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { MapPin, Loader2, Check } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  type City,
  cityLabel,
  citiesLoaded,
  findCity,
  isPlaceholderCity,
  loadCities,
  searchCities,
  CITY_SUGGESTION_LIMIT,
} from "@/lib/cities";

interface CitySelectProps {
  /** Nome da cidade já gravado ("Belo Horizonte"), se houver. */
  value: string;
  /** UF gravada, quando o registro já tem a coluna preenchida. */
  uf?: string | null;
  /** null = o usuário apagou/ainda não escolheu uma cidade válida. */
  onChange: (city: City | null) => void;
  placeholder?: string;
  className?: string;
  id?: string;
  disabled?: boolean;
}

const CitySelect = ({
  value,
  uf,
  onChange,
  placeholder = "Digite sua cidade…",
  className = "",
  id,
  disabled,
}: CitySelectProps) => {
  const [cities, setCities] = useState<City[] | null>(citiesLoaded);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  // A lista (~70 KB) desce no primeiro uso e fica em cache no módulo.
  useEffect(() => {
    let ativo = true;
    loadCities().then(lista => { if (ativo) setCities(lista); });
    return () => { ativo = false; };
  }, []);

  /** Cidade atualmente selecionada, resolvida contra a lista oficial. */
  const selected = useMemo(() => {
    if (!cities || !value) return null;
    return findCity(cities, uf ? `${value} — ${uf}` : value);
  }, [cities, value, uf]);

  // Enquanto o campo está fechado, o input espelha a seleção; ao abrir, o
  // usuário digita por cima para buscar outra. Valor herdado que não é cidade
  // ("Outra", do select antigo) não é exibido: o campo tem de parecer vazio,
  // porque de fato não há cidade informada.
  const texto = open
    ? query
    : selected
      ? cityLabel(selected)
      : isPlaceholderCity(value) ? "" : value;

  const sugestoes = useMemo(() => {
    if (!cities || !open) return [];
    return searchCities(cities, query, CITY_SUGGESTION_LIMIT);
  }, [cities, query, open]);

  // Clique fora fecha e descarta o texto não confirmado.
  useEffect(() => {
    if (!open) return;
    const fora = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) fecharSemConfirmar();
    };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [open]);

  const fecharSemConfirmar = () => {
    setOpen(false);
    setQuery("");
  };

  const escolher = (city: City) => {
    onChange(city);
    setOpen(false);
    setQuery("");
  };

  const aoDigitar = (texto: string) => {
    setQuery(texto);
    setHighlight(0);
    if (!open) setOpen(true);
    // Digitar por cima de uma seleção a desfaz: o formulário não pode continuar
    // achando que a cidade antiga vale enquanto o usuário procura outra.
    if (selected) onChange(null);
  };

  const aoTeclar = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      setHighlight(h => Math.min(h + 1, Math.max(sugestoes.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight(h => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      if (open && sugestoes[highlight]) {
        e.preventDefault();
        escolher(sugestoes[highlight]);
      }
    } else if (e.key === "Escape") {
      fecharSemConfirmar();
    }
  };

  const carregando = cities === null;
  const semResultado = open && !carregando && query.trim().length > 0 && sugestoes.length === 0;

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      <div className="relative">
        <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
        <Input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          autoComplete="off"
          disabled={disabled || carregando}
          value={carregando ? "" : texto}
          placeholder={carregando ? "Carregando cidades…" : placeholder}
          onChange={e => aoDigitar(e.target.value)}
          onFocus={() => { setOpen(true); setQuery(""); }}
          onKeyDown={aoTeclar}
          className="h-11 rounded-xl pl-9 pr-9"
        />
        {carregando ? (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground animate-spin" />
        ) : selected && !open ? (
          <Check className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-emerald-600" />
        ) : null}
      </div>

      {open && (sugestoes.length > 0 || semResultado) && (
        <ul
          role="listbox"
          className="absolute z-50 mt-1 w-full max-h-64 overflow-auto rounded-xl border border-border bg-popover shadow-lg py-1"
        >
          {sugestoes.map((c, i) => (
            <li key={`${c.name}-${c.uf}`}>
              <button
                type="button"
                role="option"
                aria-selected={i === highlight}
                // onMouseDown: o clique precisa vencer o blur do input, senão o
                // campo fecha antes de a escolha chegar.
                onMouseDown={e => { e.preventDefault(); escolher(c); }}
                onMouseEnter={() => setHighlight(i)}
                className={`w-full text-left px-3 py-2 text-sm transition-colors ${
                  i === highlight ? "bg-secondary text-foreground" : "text-muted-foreground"
                }`}
              >
                {c.name} <span className="text-[11px] uppercase tracking-wider opacity-60">{c.uf}</span>
              </button>
            </li>
          ))}
          {semResultado && (
            <li className="px-3 py-3 text-xs text-muted-foreground">
              Nenhum município encontrado para “{query.trim()}”. Confira a grafia — a lista segue o IBGE.
            </li>
          )}
        </ul>
      )}
    </div>
  );
};

export default CitySelect;
