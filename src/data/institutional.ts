/**
 * Conteúdo institucional — Sobre, Política de Privacidade e Termos de Uso.
 *
 * Ficava embutido em `pages/InstitutionalPage.tsx`, o que deixava o texto
 * acessível só por navegação: no fim do cadastro a pessoa marcava "aceito os
 * termos" sem ter como lê-los sem abandonar o formulário. Extraído para cá,
 * o mesmo conteúdo alimenta a página pública e o diálogo que abre por cima do
 * wizard (`components/LegalDocDialog.tsx`) — uma fonte só, sem risco de a
 * versão aceita divergir da publicada.
 */

import type { ElementType } from "react";
import { Home, Shield, FileText } from "lucide-react";
import { BRAND_NAME, BRAND_LEGAL_NAME } from "@/lib/brand";
import { CONTACT } from "@/lib/contact";

export type InstitutionalDocId = "sobre" | "privacidade" | "termos";

export interface InstitutionalDoc {
  icon: ElementType;
  title: string;
  subtitle: string;
  sections: { h: string; p: string }[];
}

export const INSTITUTIONAL_DOCS: Record<InstitutionalDocId, InstitutionalDoc> = {
  sobre: {
    icon: Home,
    title: "Sobre nós",
    subtitle: "Imóveis de alto padrão em Nova Lima, Belo Horizonte e Lagoa Santa · CRECI MG 7035",
    sections: [
      {
        h: "Uma imobiliária onde você é único",
        p: `A ${BRAND_LEGAL_NAME} foi fundada em 2020 por Fernando Mafuz. É uma imobiliária independente, especializada em imóveis de alto padrão, com corretores da própria casa e atendimento feito sob medida para cada cliente.`,
      },
      {
        h: "O que fazemos",
        p: "Compra e venda de casas em condomínio, apartamentos, coberturas e lotes; locação, com carteira menor e selecionada; captação junto a proprietários, inclusive de imóveis que ainda não chegaram ao mercado aberto; avaliação de imóveis; e consultoria que acompanha o cliente da busca até o registro.",
      },
      {
        h: "Onde atuamos",
        p: "Nova Lima (Vila da Serra, Vale do Sereno, Alphaville Lagoa dos Ingleses, Vale dos Cristais e Vila del Rey), Belo Horizonte (Lourdes, Savassi, Belvedere, Santa Lúcia, Sion, Mangabeiras, entre outros bairros), Lagoa Santa e Vespasiano, além de Brumadinho, Jaboticatubas e outras cidades da região metropolitana.",
      },
      {
        h: "Números da casa",
        p: "Mais de 340 contratos assinados e mais de R$ 300 milhões em vendas desde a fundação.",
      },
      {
        h: "Mafuz Index",
        p: `Cada imóvel publicado no site recebe o ${BRAND_NAME} Index (MFI), uma nota de 0 a 100 que considera documentação, localização, estrutura, amenidades, qualidade das fotos e competitividade de preço. É uma forma de mostrar, com critério, o que torna cada anúncio completo.`,
      },
      {
        h: "Unidades",
        p: "Vila da Serra (sede): R. Min. Orozimbo Nonato, 102, Sala 1101, Torre B, Nova Lima/MG · (31) 98727-7000. Alphaville: Av. Picalilly, 100, Loja 109, Nova Lima/MG · (31) 98204-6770. Lagoa Santa: R. das Framboesas, 182, Vila Jardim Presidente · (31) 98565-9383.",
      },
    ],
  },
  privacidade: {
    icon: Shield,
    title: "Política de Privacidade",
    subtitle: "Última atualização: setembro de 2026",
    sections: [
      {
        h: "Quem somos",
        p: `${BRAND_LEGAL_NAME} (Vila da Serra Imóveis Ltda., CRECI MG 7035), com sede em Nova Lima/MG. Esta política descreve como coletamos, usamos e protegemos seus dados pessoais conforme a Lei Geral de Proteção de Dados (LGPD - Lei 13.709/2018).`,
      },
      {
        h: "Dados que coletamos",
        p: "Nome completo, e-mail, telefone, cidade, preferências de imóvel (faixa de preço, bairros, tipologia), histórico de visitas e propostas. Coletamos também dados técnicos (IP, navegador, dispositivo) para fins de segurança e analytics agregado.",
      },
      {
        h: "Como usamos seus dados",
        p: "Para apresentar imóveis compatíveis com seu perfil, agendar visitas, enviar comunicações relevantes via WhatsApp/e-mail, processar propostas e cumprir obrigações legais e fiscais. Utilizamos uma assistente virtual (Gabi) para o primeiro atendimento pelo WhatsApp e pelo site, sempre com corretores da MAFUZ assumindo as negociações.",
      },
      {
        h: "Compartilhamento",
        p: "Compartilhamos dados apenas com: (i) corretores da MAFUZ envolvidos no seu atendimento; (ii) fornecedores de tecnologia que operam o site, o CRM e o WhatsApp em nosso nome, sob contrato; (iii) autoridades quando exigido por lei. Nunca vendemos seus dados.",
      },
      {
        h: "Seus direitos",
        p: `Você pode solicitar a qualquer momento: acesso, correção, exclusão, portabilidade ou anonimização dos seus dados. Para exercer, escreva para ${CONTACT.email}. Responderemos em até 15 dias úteis.`,
      },
      {
        h: "Segurança",
        p: "Aplicamos criptografia em trânsito (HTTPS/TLS), em repouso (AES-256), Row Level Security em todas as tabelas e autenticação multifator. Auditamos acessos continuamente.",
      },
      {
        h: "Cookies",
        p: "Usamos cookies essenciais (sessão, autenticação) e analíticos (anônimos, agregados). Você pode desabilitá-los no seu navegador, mas algumas funções podem deixar de funcionar.",
      },
    ],
  },
  termos: {
    icon: FileText,
    title: "Termos de Uso",
    subtitle: "Última atualização: setembro de 2026",
    sections: [
      {
        h: "Aceitação",
        p: `Ao acessar ou utilizar o site da ${BRAND_NAME}, você concorda integralmente com estes Termos de Uso e com a nossa Política de Privacidade. Se não concordar, por favor não utilize o site.`,
      },
      {
        h: "Área da equipe",
        p: "O acesso ao painel é exclusivo para administradores e corretores da MAFUZ. Cada usuário é responsável pela veracidade das informações fornecidas e pela guarda das credenciais. Atividades realizadas em sua conta são de sua responsabilidade. Notifique-nos imediatamente em caso de uso não autorizado.",
      },
      {
        h: "Uso da plataforma",
        p: "É proibido: usar a plataforma para fins ilegais; tentar acessar áreas restritas; realizar engenharia reversa; enviar spam ou conteúdo malicioso; coletar dados de terceiros sem autorização; criar contas falsas.",
      },
      {
        h: "Informações dos imóveis",
        p: `As informações dos imóveis (preço, áreas, disponibilidade e condomínio) são fornecidas pelos proprietários e podem mudar sem aviso. Confirme sempre os dados com um corretor da ${BRAND_NAME} antes de qualquer decisão. Imagens e tours 3D são ilustrativos do imóvel no momento da captação.`,
      },
      {
        h: "Intermediação",
        p: `A intermediação imobiliária é feita pela ${BRAND_LEGAL_NAME} (CRECI MG 7035), nos termos combinados com cada cliente. Valores de honorários são informados antes de qualquer contratação.`,
      },
      {
        h: "Limitação de responsabilidade",
        p: "A MAFUZ não é responsáveis por: condições do imóvel após a entrega; vícios ocultos não detectáveis na vistoria; conduta de terceiros (vendedores, compradores, parceiros). Sempre recomendamos vistoria técnica e assessoria jurídica.",
      },
      {
        h: "Propriedade intelectual",
        p: `Todo o conteúdo do site (marca, design, textos, fotos, MFI e assistente virtual) é propriedade da ${BRAND_NAME} ou licenciado. Reprodução não autorizada é proibida.`,
      },
      {
        h: "Foro",
        p: "Estes termos são regidos pelas leis brasileiras. Fica eleito o foro da Comarca de Nova Lima/MG para dirimir quaisquer questões.",
      },
    ],
  },
};
