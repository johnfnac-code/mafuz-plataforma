// Tipos baseados nas respostas reais do Imoview.
export interface PagedQuery {
  numeroPagina: number;
  numeroRegistros: number;
}

export interface ImoveisQuery extends Partial<PagedQuery> {
  /** Base local: inclui imóveis de todas as origens (não só os sincronizados do Imoview). */
  todasFontes?: boolean;
  finalidade?: 1 | 2;
  tipoImovel?: number;
  /** Nome do tipo (Casa, Apartamento, etc) — usado pelo dbAdapter quando o codigo não mapeia direto na coluna property_type. */
  tipoImovelNome?: string;
  codigoCidade?: number;
  /** Nome da cidade — usado pelo dbAdapter (ilike em city). */
  cidadeNome?: string;
  codigoBairro?: number;
  /** Nome do bairro — usado pelo dbAdapter (ilike em neighborhood). */
  bairroNome?: string;
  codigoUnidade?: number;
  situacao?: number;
  /** Nome da situação (Disponível, Vendido…) — usado pelo dbAdapter. */
  situacaoNome?: string;
  textoPesquisa?: string;
  valorMinimo?: number;
  valorMaximo?: number;
  valorCondominioMinimo?: number;
  valorCondominioMaximo?: number;
  areaMinima?: number;
  areaMaxima?: number;
  quartos?: number;
  suites?: number;
  banheiros?: number;
  vagas?: number;
}

export interface ImovelResumo {
  codigo: number;
  /** id (uuid) da ficha no site, quando o resumo vem da base local. */
  propertyId?: string;
  codigomae?: number;
  titulo: string;
  metadescription?: string;
  codigoauxiliar?: string;
  unidade?: number;
  nomeunidade?: string;
  finalidade: "Aluguel" | "Venda" | string;
  destinacao?: string;
  codigodestinacao?: number;
  codigotipo?: number;
  tipo?: string;
  situacao?: string;
  valor?: string;
  valorcondominio?: string;
  valormaiscondominio?: string;
  valormaiscondominiomaisiptu?: string;
  valoriptu?: string;
  valoriptuanual?: string;
  codigobairro?: number;
  bairro?: string;
  codigocidade?: number;
  cidade?: string;
  estado?: string;
  cep?: string;
  endereco?: string;
  codigocondominio?: number;
  nomecondominio?: string;
  fotos?: Array<{ url: string; descricao?: string } | string>;
  urlFotoPrincipal?: string;
  urlfotoprincipal?: string;
  quartos?: number;
  suites?: number;
  banheiros?: number;
  vagas?: number;
  areaprivativa?: number;
  areaconstruida?: number;
  areatotal?: number;
  // captação
  datacadastro?: string;
  dataultimaatualizacao?: string;
  exclusividade?: boolean;
  comfoto?: boolean;
  complaca?: boolean;
  placanaoautorizada?: boolean;
  captador?: string;
  codigocaptador?: number;
  comissao?: number;
  // pareceres
  parecer?: string;
  motivoparecer?: string;
}

export interface ImoveisResponse {
  quantidade: number;
  menorvalor?: number;
  maiorvalor?: number;
  menorarea?: number;
  maiorarea?: number;
  lista: ImovelResumo[];
  __aggregated?: { pages: number; total: number };
}

export interface ImovelDetalheResponse {
  imovel?: ImovelResumo & {
    descricaowebsite?: string;
    descricaocompleta?: string;
    videos?: string[];
    plantas?: string[];
    caracteristicas?: string[];
  };
}

export interface CondominioResumo {
  codigo: number;
  nome: string;
  bairro?: string;
  cidade?: string;
  estado?: string;
  regiao?: string;
  tipo?: "vertical" | "horizontal" | string;
  quantidadeimoveis?: number;
  comfoto?: boolean;
}

export interface CondominiosResponse {
  quantidade: number;
  lista: CondominioResumo[];
  __aggregated?: { pages: number; total: number };
}

export interface ListaItem<T = number> {
  codigo: T;
  nome: string;
  estado?: string;
}

export interface ListaResponse<T = number> {
  quantidade: number;
  lista: ListaItem<T>[];
}

// ============= Atendimentos / CRM =============
export type TipoNegocio = "venda" | "aluguel";
export type Termometro = "Indefinido" | "Frio" | "Morno" | "Quente";
export type TipoAtendimento = "On-line" | "Presencial" | "Telefônico" | "Plantão" | string;

export interface AtendimentoResumo {
  codigo: number;
  tipo?: TipoNegocio | string;
  tiponegocio?: string;
  etapa?: string;
  codigoetapa?: number;
  termometro?: Termometro | string;
  midiaorigem?: string;
  codigomidiaorigem?: number;
  ultimainteracao?: string;
  dataultimainteracao?: string;
  tipoatendimento?: TipoAtendimento;
  corretor?: string;
  codigocorretor?: number;
  ativo?: boolean;
  ehativo?: boolean;
  motivodescarte?: string;
  unidade?: string;
  equipe?: string;
  // datas para semana do mês
  datacadastro?: string;
  datacriacao?: string;
}

export interface AtendimentosResponse {
  quantidade: number;
  lista: AtendimentoResumo[];
  __aggregated?: { pages: number; total: number };
}

export interface AtendimentosQuery extends Partial<PagedQuery> {
  tipo?: TipoNegocio;
  finalidade?: 1 | 2; // 1=Aluguel, 2=Venda (alguns endpoints usam isso)
  ativo?: boolean;
  dataInicio?: string; // dd/MM/yyyy
  dataFim?: string;
  codigoCorretor?: number;
  codigoUnidade?: number;
}

// ============= Cliente =============
export interface ClienteResumo {
  codigo: number;
  codigoauxiliar?: string;
  nome: string;
  razaosocial?: string;
  cpfcnpj?: string;
  email?: string;
  telefone?: string;
  tipo?: "pessoa" | "empresa" | string;
  pessoafisica?: boolean;
  genero?: string;
  estadocivil?: string;
  classificacao?: number;
  relacionamentos?: string[];
  etiquetas?: string[];
  profissao?: string;
  rendaaproximada?: number;
  faixaetaria?: string;
  datanascimento?: string;
}

export interface ClientesResponse {
  quantidade: number;
  lista: ClienteResumo[];
  __aggregated?: { pages: number; total: number };
}

// ============= Usuário =============
export interface UsuarioResumo {
  codigo: number;
  codigoauxiliar?: string;
  nome: string;
  cargo?: string;
  perfil?: string;
  setor?: string;
  email?: string;
  telefone?: string;
  creci?: string;
  situacao?: "Ativo" | "Desativado" | string;
  ativo?: boolean;
  atuacao?: "Ambos" | "Venda" | "Aluguel" | string;
  fotourl?: string;
}

export interface UsuariosResponse {
  quantidade: number;
  lista: UsuarioResumo[];
  __aggregated?: { pages: number; total: number };
}

// ============= Empreendimento =============
export interface EmpreendimentoResumo {
  codigo: number;
  nome: string;
  tipo?: "vertical" | "horizontal" | string;
  destinacao?: string;
  vgv?: number;
  unidadesdisponiveis?: number;
  cidade?: string;
  bairro?: string;
  captador?: string;
  situacao?: string;
}

export interface EmpreendimentosResponse {
  quantidade: number;
  lista: EmpreendimentoResumo[];
  __aggregated?: { pages: number; total: number };
}

// ============= Filtros globais para indicadores =============
export interface IndicatorsFilters {
  mes?: number;       // 1-12
  ano?: number;
  unidade?: number | "all";
  equipe?: string | "all";
  captador?: number | "all";
  etiqueta?: string | "all";
  /** "Aplicar período somente nos funis" */
  apenasFunil?: boolean;
}
