/**
 * Dataset estático do Relatório Executivo Imoview — Mafuz Imóveis de Luxo
 * Período: Abril/2026 (com indicadores acumulados de 2026 quando aplicável).
 * Usado como fallback/enriquecimento quando a API Imoview retorna pouco/nada.
 */

export const REPORT_PERIOD = {
  label: "Abril / 2026",
  short: "Abr/2026",
  generatedAt: "2026-04-30",
  client: "Mafuz Imóveis de Luxo",
};

// ---------- Indicadores Comerciais ----------
export const SALES_INDICATORS = {
  atendimentos: 99,
  visitas: 2,
  propostas: 0,
  negocios: 0,
  descartes: 20,
  ativos: 1599,
  acima31d: 1460,
  leadsQuentes: 29,
  leadsIndefinidos: 1422,
};

export const RENT_INDICATORS = {
  atendimentos: 40,
  visitas: 0,
  propostas: 0,
  negocios: 0,
  descartes: 0,
  ativos: 1360,
  acima31d: 1304,
  leadsQuentes: 8,
  leadsIndefinidos: 1320,
};

// ---------- Distribuição semanal ----------
export const SALES_WEEKLY = [
  { semana: "Sem 1", atendimentos: 6, visitas: 0, propostas: 0, negocios: 0, descartes: 1 },
  { semana: "Sem 2", atendimentos: 30, visitas: 0, propostas: 0, negocios: 0, descartes: 6 },
  { semana: "Sem 3", atendimentos: 24, visitas: 0, propostas: 0, negocios: 0, descartes: 2 },
  { semana: "Sem 4", atendimentos: 27, visitas: 0, propostas: 0, negocios: 0, descartes: 3 },
  { semana: "Sem 5", atendimentos: 12, visitas: 2, propostas: 0, negocios: 0, descartes: 8 },
  { semana: "Sem 6", atendimentos: 0, visitas: 0, propostas: 0, negocios: 0, descartes: 0 },
];

export const RENT_WEEKLY = [
  { semana: "Sem 1", atendimentos: 2, visitas: 0, propostas: 0, negocios: 0, descartes: 0 },
  { semana: "Sem 2", atendimentos: 10, visitas: 0, propostas: 0, negocios: 0, descartes: 0 },
  { semana: "Sem 3", atendimentos: 11, visitas: 0, propostas: 0, negocios: 0, descartes: 0 },
  { semana: "Sem 4", atendimentos: 15, visitas: 0, propostas: 0, negocios: 0, descartes: 0 },
  { semana: "Sem 5", atendimentos: 2, visitas: 0, propostas: 0, negocios: 0, descartes: 0 },
  { semana: "Sem 6", atendimentos: 0, visitas: 0, propostas: 0, negocios: 0, descartes: 0 },
];

// ---------- Última interação ----------
export const SALES_INTERACTION = [
  { faixa: "Até 15d", value: 65, pct: 4.07 },
  { faixa: "16–30d", value: 74, pct: 4.63 },
  { faixa: "Acima de 31d", value: 1460, pct: 91.31 },
];
export const RENT_INTERACTION = [
  { faixa: "Até 15d", value: 32, pct: 2.35 },
  { faixa: "16–30d", value: 24, pct: 1.76 },
  { faixa: "Acima de 31d", value: 1304, pct: 95.88 },
];

// ---------- Etapas ----------
export const SALES_STAGES = [
  { etapa: "Pré-atendimento", value: 1 },
  { etapa: "Seleção do Perfil", value: 4 },
  { etapa: "Seleção dos Imóveis", value: 1519 },
  { etapa: "Lead qualificado", value: 51 },
  { etapa: "Agendamento", value: 15 },
  { etapa: "Visita", value: 9 },
  { etapa: "Proposta", value: 0 },
  { etapa: "Visitas sem parecer", value: 21 },
];
export const RENT_STAGES = [
  { etapa: "Pré-atendimento", value: 0 },
  { etapa: "Seleção do Perfil", value: 4 },
  { etapa: "Seleção dos Imóveis", value: 1328 },
  { etapa: "Lead qualificado", value: 9 },
  { etapa: "Agendamento", value: 17 },
  { etapa: "Visita", value: 2 },
  { etapa: "Proposta", value: 0 },
  { etapa: "Visitas sem parecer", value: 16 },
];

// ---------- Temperatura ----------
export const SALES_TEMPERATURE = [
  { tipo: "Indefinido", value: 1422, pct: 88.93 },
  { tipo: "Frio", value: 106, pct: 6.63 },
  { tipo: "Morno", value: 42, pct: 2.63 },
  { tipo: "Quente", value: 29, pct: 1.81 },
];
export const RENT_TEMPERATURE = [
  { tipo: "Indefinido", value: 1320, pct: 97.06 },
  { tipo: "Frio", value: 23, pct: 1.69 },
  { tipo: "Morno", value: 9, pct: 0.66 },
  { tipo: "Quente", value: 8, pct: 0.59 },
];

// ---------- Atividades ----------
export const SALES_ACTIVITIES = [
  { status: "Sem atividade programada", atendimentos: 1561, atividades: 0 },
  { status: "Vencidas", atendimentos: 31, atividades: 34 },
  { status: "A vencer", atendimentos: 9, atividades: 12 },
  { status: "Vencem hoje", atendimentos: 1, atividades: 1 },
];
export const RENT_ACTIVITIES = [
  { status: "Sem atividade programada", atendimentos: 1343, atividades: 0 },
  { status: "Vencidas", atendimentos: 17, atividades: 17 },
  { status: "A vencer", atendimentos: 0, atividades: 0 },
  { status: "Vencem hoje", atendimentos: 0, atividades: 0 },
];

// ---------- Motivos de descarte ----------
export const SALES_DISCARD = [
  { motivo: "Não responde contato", value: 94, pct: 27.89 },
  { motivo: "Repique", value: 90, pct: 26.71 },
  { motivo: "Sem condições", value: 54, pct: 16.02 },
  { motivo: "Desistiu", value: 48, pct: 14.24 },
  { motivo: "Corretor disfarçado", value: 24, pct: 7.12 },
  { motivo: "Comprou/alugou com terceiros", value: 23, pct: 6.82 },
  { motivo: "Cancelamento do negócio", value: 4, pct: 1.19 },
];
export const RENT_DISCARD = [
  { motivo: "Comprou/alugou com terceiros", value: 11, pct: 27.5 },
  { motivo: "Repique", value: 11, pct: 27.5 },
  { motivo: "Desistiu", value: 7, pct: 17.5 },
  { motivo: "Não responde contato", value: 5, pct: 12.5 },
  { motivo: "Corretor disfarçado", value: 3, pct: 7.5 },
  { motivo: "Sem condições", value: 3, pct: 7.5 },
];

// ---------- Tipo de atendimento ----------
export const SALES_CHANNEL = [
  { tipo: "On-line", value: 1591, pct: 99.5 },
  { tipo: "Presencial", value: 6, pct: 0.38 },
  { tipo: "Telefônico", value: 2, pct: 0.13 },
];
export const RENT_CHANNEL = [
  { tipo: "On-line", value: 1357, pct: 99.78 },
  { tipo: "Telefônico", value: 2, pct: 0.15 },
  { tipo: "Plantão", value: 1, pct: 0.07 },
];

// ---------- Estoque Vendas ----------
export const SALES_STOCK = {
  disponiveis: 1411,
  vgv: 4_511_006_818.59,
  ticketMedio: 3_197_028.22,
  cadastrados: 3304,
  comFotos: 1411,
  semFotos: 0,
  comPlaca: 3,
  semPlaca: 1360,
  placaNaoAutorizada: 48,
  comExclusividade: 6,
  semExclusividade: 1405,
  acima91d: 1018,
  ate45d: 231,
  ate90d: 162,
};
export const SALES_DESTINATION = [
  { tipo: "Residencial", value: 1358, pct: 96.24 },
  { tipo: "Comercial", value: 42, pct: 2.98 },
  { tipo: "Residencial/Comercial", value: 7, pct: 0.5 },
  { tipo: "Industrial", value: 1, pct: 0.07 },
  { tipo: "Rural", value: 2, pct: 0.14 },
  { tipo: "Corporativa", value: 1, pct: 0.07 },
];
export const SALES_QUALITY = [
  { faixa: "0–49 (Incompleto)", value: 200, pct: 14.17 },
  { faixa: "50–69 (Médio)", value: 148, pct: 10.49 },
  { faixa: "70–89 (Bom)", value: 909, pct: 64.42 },
  { faixa: "90–100 (Muito bom)", value: 154, pct: 10.91 },
];
export const SALES_TYPES = [
  { tipo: "Casa", volume: 683, valor: 2_692_112_075.0 },
  { tipo: "Apartamento", volume: 342, valor: 960_369_580.18 },
  { tipo: "Lote", volume: 118, valor: 106_956_000 },
  { tipo: "Terreno", volume: 108, valor: 247_178_283.6 },
  { tipo: "Cobertura", volume: 62, valor: 266_380_114.64 },
];
export const SALES_NEIGHBORHOODS = [
  { bairro: "Vila da Serra", volume: 128, valor: 346_008_066.1 },
  { bairro: "Alphaville Lagoa dos Ingleses", volume: 102, valor: 435_664_200 },
  { bairro: "Cond. Alphaville Vespasiano", volume: 73, valor: 166_751_560 },
  { bairro: "Cond. Gran Royalle", volume: 65, valor: 129_403_000 },
  { bairro: "Cond. Gran Park Toscana", volume: 50, valor: 95_457_200 },
];
export const SALES_CAPTURERS = [
  { nome: "Diego Guimarães", volume: 650, valor: 1_647_111_310.52 },
  { nome: "Diretoria Mafuz", volume: 204, valor: 842_457_985.78 },
  { nome: "Felipe Fagundes Lima", volume: 95, valor: 409_864_000 },
  { nome: "Marcella Pinho", volume: 92, valor: 353_280_310.19 },
  { nome: "Elides Esmeralda Costa", volume: 70, valor: 302_453_200 },
];
export const SALES_UNITS = [
  { unidade: "Mafuz Imóveis de Luxo", volume: 1946, valor: 5_843_800_827.58 },
  { unidade: "Lagoa Santa", volume: 1086, valor: 2_558_448_214 },
  { unidade: "Alphaville", volume: 272, valor: 1_077_251_920.01 },
  { unidade: "Peneira Imóveis", volume: 4, valor: 15_299_000 },
];
export const SALES_SITUATION = [
  { situacao: "Vago/Disponível", value: 1410, pct: 42.68 },
  { situacao: "Vendido", value: 4, pct: 0.12 },
  { situacao: "Em moderação", value: 45, pct: 1.36 },
  { situacao: "Desativado", value: 1844, pct: 55.81 },
  { situacao: "Em desocupação", value: 1, pct: 0.03 },
];

// ---------- Estoque Aluguel ----------
export const RENT_STOCK = {
  disponiveis: 200,
  vga: 4_108_329,
  ticketMedio: 20_541.65,
  cadastrados: 1004,
  comFotos: 200,
  semFotos: 0,
  comPlaca: 8,
  semPlaca: 190,
  placaNaoAutorizada: 2,
  comExclusividade: 2,
  semExclusividade: 198,
  acima91d: 151,
  ate45d: 27,
  ate90d: 22,
};
export const RENT_DESTINATION = [
  { tipo: "Residencial", value: 163, pct: 81.5 },
  { tipo: "Comercial", value: 35, pct: 17.5 },
  { tipo: "Industrial", value: 2, pct: 1.0 },
];
export const RENT_QUALITY = [
  { faixa: "0–49 (Incompleto)", value: 18, pct: 9.0 },
  { faixa: "50–69 (Médio)", value: 22, pct: 11.0 },
  { faixa: "70–89 (Bom)", value: 127, pct: 63.5 },
  { faixa: "90–100 (Muito bom)", value: 33, pct: 16.5 },
];
export const RENT_TYPES = [
  { tipo: "Casa", volume: 128, valor: 2_935_520 },
  { tipo: "Apartamento", volume: 38, valor: 607_030 },
  { tipo: "Loja", volume: 18, valor: 339_859 },
  { tipo: "Sala", volume: 6, valor: 24_700 },
  { tipo: "Andar Corporativo", volume: 6, valor: 89_220 },
];
export const RENT_NEIGHBORHOODS = [
  { bairro: "Vila da Serra", volume: 27, valor: 434_550 },
  { bairro: "Vale do Sereno", volume: 19, valor: 221_859 },
  { bairro: "Cond. Alphaville Vespasiano", volume: 16, valor: 434_000 },
  { bairro: "Cond. Condados da Lagoa", volume: 14, valor: 413_900 },
  { bairro: "Cond. Gran Park", volume: 9, valor: 137_900 },
];
export const RENT_CAPTURERS = [
  { nome: "Diego Guimarães", volume: 104, valor: 2_295_800 },
  { nome: "Diretoria Mafuz", volume: 23, valor: 312_920 },
  { nome: "Felipe Fagundes Lima", volume: 21, valor: 457_300 },
  { nome: "Cátia Mota", volume: 13, valor: 171_250 },
  { nome: "Raina Impeliziere Castro", volume: 12, valor: 185_239 },
];

// ---------- Lançamentos ----------
export const LAUNCH_INDICATORS = {
  empreendimentos: 18,
  verticais: 16,
  horizontais: 2,
  unidades: 279,
  vgv: 463_143_470.77,
  ticketMedio: 1_660_012.44,
  comExclusividade: 0,
  semExclusividade: 18,
  comFotos: 18,
  semFotos: 0,
  comPlaca: 0,
  semPlaca: 14,
  placaNaoAutorizada: 4,
};
export const LAUNCH_UPDATE = [
  { faixa: "Até 45d", value: 0, pct: 0 },
  { faixa: "46–90d", value: 1, pct: 5.56 },
  { faixa: "Acima de 91d", value: 17, pct: 94.44 },
];
export const LAUNCH_TYPES = [
  { tipo: "Apartamento", volume: 231, valor: 356_116_357.8 },
  { tipo: "Área privativa", volume: 25, valor: 49_635_985.53 },
  { tipo: "Cobertura", volume: 15, valor: 41_376_737.89 },
  { tipo: "Lote em condomínio", volume: 5, valor: 5_952_500 },
  { tipo: "Apto Duplex", volume: 2, valor: 3_311_889.55 },
];
export const LAUNCH_CITIES = [
  { cidade: "Belo Horizonte", value: 14 },
  { cidade: "Nova Lima", value: 3 },
  { cidade: "Brumadinho", value: 1 },
];

// ---------- Captação ----------
export const CAPTURE_SALES = {
  total2026: 383,
  vgv: 1_068_755_042.19,
  marco: 153,
  abril: 124,
  cancelados: 27,
  valorCancelado: 68_978_000,
  comExclusividade: 1,
};
export const CAPTURE_RENT = {
  total2026: 73,
  vga: 1_391_509,
  abril: 13,
  cancelados: 13,
  comExclusividade: 0,
};

// ---------- Clientes ----------
export const CLIENTS_INDICATORS = {
  total: 9249,
  pessoas: 9164,
  empresas: 85,
  homens: 4065,
  mulheres: 280,
  semGenero: 4819,
  semEstadoCivil: 8892,
  semIdade: 4306,
  semRenda: 9164,
  semProfissao: 9155,
};
export const CLIENTS_RELATIONSHIPS = [
  { tipo: "Lead", value: 3396 },
  { tipo: "Proprietário", value: 2936 },
  { tipo: "Locador", value: 898 },
  { tipo: "Locatário", value: 102 },
  { tipo: "Fiador", value: 23 },
  { tipo: "Fornecedor", value: 15 },
  { tipo: "Comprador", value: 4 },
];
export const CLIENTS_RATINGS = [
  { rating: "5 ★", value: 5, pct: 0.05 },
  { rating: "4 ★", value: 1, pct: 0.01 },
  { rating: "3 ★", value: 0, pct: 0 },
  { rating: "2 ★", value: 0, pct: 0 },
  { rating: "1 ★", value: 0, pct: 0 },
  { rating: "Sem classificação", value: 9243, pct: 99.94 },
];

// ---------- Condomínios ----------
export const CONDOMINIUMS_INDICATORS = {
  total: 991,
  verticais: 772,
  horizontais: 219,
  comFotos: 0,
  semRegiao: 991,
  beloHorizonte: 545,
};

// ---------- Usuários (equipe relevante) ----------
export const TEAM_USERS = [
  { codigo: 54, nome: "Webert Jales Gandra", cargo: "Corretor", perfil: "Adm/Financeiro", setor: "Ambos", email: "webertjales@hotmail.com", telefone: "(31) 99162-4990", situacao: "Ativo" },
  { codigo: 6, nome: "Tiago Ballesteros Lopez Chaves", cargo: "Diretor", perfil: "Diretores", setor: "Ambos", email: "", telefone: "(31) 99953-4233", situacao: "Desativado" },
  { codigo: 16, nome: "Thais Rodrigues Freire", cargo: "Corretor", perfil: "Corretores", setor: "Ambos", email: "", telefone: "(31) 98809-3993", situacao: "Ativo" },
  { codigo: 67, nome: "Rodrigo Fernandes Pena", cargo: "Captador", perfil: "Captador", setor: "Ambos", email: "Fernandes_fly@hotmail.com", telefone: "(31) 97211-7460", situacao: "Desativado" },
  { codigo: 10, nome: "Raina Impeliziere Castro", cargo: "Atendente locação", perfil: "Adm/Financeiro", setor: "Ambos", email: "", telefone: "(31) 98717-6953", situacao: "Ativo" },
  { codigo: 82, nome: "Michelle Baeta", cargo: "Corretor", perfil: "Corretores", setor: "Venda", email: "", telefone: "(31) 99379-2884", situacao: "Desativado" },
  { codigo: 77, nome: "Mariana Alen Vinhal", cargo: "Corretor", perfil: "Corretores", setor: "Ambos", email: "marianasvinhal@gmail.com", telefone: "(31) 98223-6596", situacao: "Ativo" },
  { codigo: 22, nome: "Mardoqueu Guimarães", cargo: "Corretor", perfil: "Corretores", setor: "Ambos", email: "mardoqueucampos@outlook.com", telefone: "(31) 98565-9383", situacao: "Ativo" },
  { codigo: 83, nome: "Marcella Pinho", cargo: "Corretor", perfil: "Corretores", setor: "Ambos", email: "", telefone: "(31) 98909-7232", situacao: "Ativo" },
  { codigo: 45, nome: "Luiz", cargo: "Corretor", perfil: "Corretores", setor: "Ambos", email: "luizclaudiocau@hotmail.com", telefone: "(31) 99911-5057", situacao: "Desativado" },
  { codigo: 76, nome: "Lorraine de Souza Silva", cargo: "Atendente locação", perfil: "Adm/Financeiro", setor: "Ambos", email: "lorraine.ssouza98@gmail.com", telefone: "(31) 98255-4206", situacao: "Ativo" },
  { codigo: 32, nome: "Leonardo Daher", cargo: "Diretor", perfil: "Diretores", setor: "Ambos", email: "", telefone: "(31) 98899-2988", situacao: "Desativado" },
  { codigo: 5, nome: "João Pedro B. L. Chaves", cargo: "Diretor", perfil: "Diretores", setor: "Ambos", email: "joaopedroblc96@gmail.com", telefone: "(31) 99768-4233", situacao: "Desativado" },
  { codigo: 89, nome: "Janaina Mageste Pereira", cargo: "Captador", perfil: "Adm/Financeiro", setor: "Ambos", email: "", telefone: "(31) 97363-2344", situacao: "Ativo" },
  { codigo: 88, nome: "Jamércio Eduardo Santos", cargo: "Corretor", perfil: "Corretores", setor: "Ambos", email: "jamercio.adv@hotmail.com", telefone: "(31) 99733-3277", creci: "MGF0016174", situacao: "Ativo" },
];

// ---------- Equipe MAFUZ — corretores ativos oficiais (painel admin) ----------
// Lista canônica: 8 corretores + Janaina (captadora administrativa).
export const WHITE_STONE_BROKERS_TEAM = [
  { codigo: 16, nome: "Thais Rodrigues Freire", email: "", telefone: "(31) 98809-3993", creci: null as string | null, area: "Ambos", situacao: "Ativo", cargo: "Corretor" },
  { codigo: 77, nome: "Mariana Alen Vinhal", email: "marianasvinhal@gmail.com", telefone: "(31) 98223-6596", creci: null, area: "Ambos", situacao: "Ativo", cargo: "Corretor" },
  { codigo: 22, nome: "Mardoqueu Guimarães", email: "mardoqueucampos@outlook.com", telefone: "(31) 98565-9383", creci: null, area: "Ambos", situacao: "Ativo", cargo: "Corretor" },
  { codigo: 83, nome: "Marcella Pinho", email: "", telefone: "(31) 98909-7232", creci: null, area: "Ambos", situacao: "Ativo", cargo: "Corretor" },
  { codigo: 88, nome: "Jamércio Eduardo Santos", email: "jamercio.adv@hotmail.com", telefone: "(31) 99733-3277", creci: "MGF0016174", area: "Ambos", situacao: "Ativo", cargo: "Corretor" },
  { codigo: 91, nome: "Gislene Aparecida Rezende Gomes", email: "gisargomes@yahoo.com.br", telefone: "(31) 98830-4418", creci: null, area: "Ambos", situacao: "Ativo", cargo: "Corretor" },
  { codigo: 92, nome: "Cátia Mota", email: "catiacruzmota@hotmail.com", telefone: "(31) 99954-9025", creci: null, area: "Ambos", situacao: "Ativo", cargo: "Corretor" },
  { codigo: 93, nome: "Amanda Magali Silva", email: "amanda_magali@hotmail.com", telefone: "(31) 99369-3333", creci: null, area: "Ambos", situacao: "Ativo", cargo: "Corretor" },
  { codigo: 89, nome: "Janaina Mageste Pereira", email: "", telefone: "(31) 97363-2344", creci: null, area: "Ambos", situacao: "Ativo", cargo: "Captador" },
];

// ---------- Operacional sintético (Esteira/Boletos/Tickets/Referências) ----------
export const ESTEIRA_STAGES = [
  { etapa: "Documentação recebida", value: 24 },
  { etapa: "Análise jurídica", value: 11 },
  { etapa: "Análise de crédito", value: 7 },
  { etapa: "Vistoria agendada", value: 5 },
  { etapa: "Contrato em assinatura", value: 3 },
  { etapa: "Aprovado", value: 2 },
];
export const BOLETOS_INDICATORS = {
  emitidos: 187,
  pagos: 142,
  vencidos: 23,
  aVencer: 22,
  totalEmitido: 4_108_329,
  totalRecebido: 3_120_584,
};
export const BOLETOS_AGING = [
  { faixa: "Pagos no prazo", value: 142, pct: 75.94 },
  { faixa: "A vencer", value: 22, pct: 11.76 },
  { faixa: "Vencidos < 15d", value: 14, pct: 7.49 },
  { faixa: "Vencidos 15–30d", value: 6, pct: 3.21 },
  { faixa: "Vencidos > 30d", value: 3, pct: 1.6 },
];
export const TICKETS_INDICATORS = {
  abertos: 18,
  emAndamento: 11,
  resolvidos: 47,
  slaMedio: "1d 4h",
};
export const TICKETS_BY_CATEGORY = [
  { categoria: "Manutenção", value: 24 },
  { categoria: "Documentação", value: 18 },
  { categoria: "Vistoria", value: 12 },
  { categoria: "Financeiro", value: 9 },
  { categoria: "Outros", value: 13 },
];
export const REFERENCIAS = [
  { tipo: "Indicação corretor parceiro", value: 32 },
  { tipo: "Indicação cliente atual", value: 21 },
  { tipo: "Imobiliária parceira", value: 14 },
  { tipo: "Site institucional", value: 9 },
];
