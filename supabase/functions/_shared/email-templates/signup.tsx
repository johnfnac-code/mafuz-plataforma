/// <reference types="npm:@types/react@18.3.1" />

import * as React from 'npm:react@18.3.1'

import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Img,
  Link,
  Preview,
  Text,
  Hr,
} from 'npm:@react-email/components@0.0.22'
import { BRAND_NAME, BRAND_LEGAL_NAME } from '../brand.ts'
import { CONTACT } from '../contact.ts'

interface SignupEmailProps {
  siteName: string
  siteUrl: string
  recipient: string
  confirmationUrl: string
}

export const SignupEmail = ({
  siteName,
  siteUrl,
  recipient,
  confirmationUrl,
}: SignupEmailProps) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>{`Confirme seu e-mail — ${BRAND_NAME}`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Img
          src="https://mafuz.site/pwa-192.png"
          alt={BRAND_NAME}
          width="48"
          height="48"
          style={{ margin: '0 0 24px' }}
        />
        <Heading style={h1}>{`Bem-vindo à ${BRAND_NAME}`}</Heading>
        <Text style={text}>
          Obrigado por criar sua conta. Confirme seu endereço de e-mail para começar a explorar imóveis de alto padrão em Belo Horizonte e Nova Lima.
        </Text>
        <Text style={textSmall}>
          E-mail:{' '}
          <Link href={`mailto:${recipient}`} style={link}>
            {recipient}
          </Link>
        </Text>
        <Button style={button} href={confirmationUrl}>
          Confirmar e-mail
        </Button>
        <Hr style={divider} />
        <Text style={footer}>
          Se você não criou esta conta, ignore este e-mail com segurança.
        </Text>
        {/* O remetente é `noreply@`: sem este endereço no corpo, responder o
            e-mail é escrever para o vazio. */}
        <Text style={footerContact}>{`Dúvidas? ${CONTACT.email}`}</Text>
        <Text style={footerBrand}>{`© ${BRAND_LEGAL_NAME}`}</Text>
      </Container>
    </Body>
  </Html>
)

export default SignupEmail

const main = { backgroundColor: '#ffffff', fontFamily: "'Inter', 'Helvetica Neue', Arial, sans-serif" }
const container = { padding: '40px 32px', maxWidth: '480px', margin: '0 auto' }
const h1 = {
  fontSize: '24px',
  fontWeight: '600' as const,
  color: '#141414',
  margin: '0 0 16px',
  fontFamily: "'Georgia', 'Times New Roman', serif",
  letterSpacing: '-0.02em',
}
const text = { fontSize: '15px', color: '#141414', lineHeight: '1.6', margin: '0 0 24px' }
const textSmall = { fontSize: '13px', color: '#737373', lineHeight: '1.5', margin: '0 0 28px' }
const link = { color: '#141414', textDecoration: 'underline' }
const button = {
  backgroundColor: '#141414',
  color: '#faf8f5',
  fontSize: '14px',
  fontWeight: '500' as const,
  borderRadius: '9999px',
  padding: '14px 28px',
  textDecoration: 'none',
  letterSpacing: '0.02em',
}
const divider = { borderColor: '#e5e2dc', margin: '32px 0' }
const footer = { fontSize: '12px', color: '#999999', margin: '0 0 8px', lineHeight: '1.5' }
const footerContact = { fontSize: '12px', color: '#999999', margin: '0 0 8px', lineHeight: '1.5' }
const footerBrand = { fontSize: '11px', color: '#bfbfbf', margin: '0', letterSpacing: '0.05em', textTransform: 'uppercase' as const }
