/**
 * E-mail da conta no onboarding — mostrado, não perguntado.
 *
 * Os quatro wizards (comprador, corretor, proprietário e imobiliária) pediam o
 * e-mail de novo, num campo livre, logo depois de a pessoa ter entrado com um.
 * O teste de mesa digitou ali um endereço diferente do da conta: o perfil
 * nasceu com um e-mail que não é o que autentica, e tudo que o sistema manda
 * depois — aviso de aprovação, recuperação de senha, notificação de lead —
 * passa a sair para uma caixa que não é a de quem faz login. Ninguém percebia,
 * porque o cadastro concluía normalmente.
 *
 * Aqui o campo é só leitura e vem do usuário autenticado. Quem quiser outro
 * endereço troca o e-mail da conta — assim perfil e login continuam sendo a
 * mesma coisa.
 */

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lock } from "lucide-react";

interface AccountEmailFieldProps {
  /** `user.email` da sessão. */
  email: string;
  /** Altura do input do wizard onde ele é usado (h-12 nos de pessoa, h-11 no da imobiliária). */
  heightClassName?: string;
}

const AccountEmailField = ({ email, heightClassName = "h-12" }: AccountEmailFieldProps) => (
  <div>
    <Label htmlFor="account-email" className="text-xs uppercase tracking-wider text-muted-foreground">
      E-mail
    </Label>
    <div className="relative mt-1">
      {/* readOnly em vez de disabled: continua selecionável para copiar e é
          lido normalmente por leitor de tela — só não aceita edição. */}
      <Input
        id="account-email"
        type="email"
        value={email}
        readOnly
        aria-readonly="true"
        placeholder="—"
        className={`${heightClassName} rounded-xl pr-10 bg-muted/40 text-muted-foreground cursor-default focus-visible:ring-0`}
      />
      <Lock className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground/60" aria-hidden="true" />
    </div>
    <p className="text-[10px] text-muted-foreground mt-1 italic">
      E-mail da sua conta — o mesmo que você usa para entrar.
    </p>
  </div>
);

export default AccountEmailField;
