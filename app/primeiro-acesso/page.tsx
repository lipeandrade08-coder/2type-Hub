import Link from "next/link";
import { requireHubMembership } from "../../lib/hub/membership";
import { getFirstAccessStatus } from "../../lib/hub/first-access";
import { changePassword, continueToDashboard } from "./actions";
import { signOut } from "../login/actions";
import { SubmitButton } from "../components/submit-button";

export const dynamic = "force-dynamic";

const messages: Record<string, string> = {
  formato: "Informe a senha atual e use uma nova senha com pelo menos 12 caracteres e até 72 bytes.",
  confirmacao: "A confirmação precisa ser igual à nova senha.",
  igual: "Escolha uma senha diferente da atual.",
  fraca: "A nova senha não atende aos requisitos de segurança. Escolha outra.",
  atual: "Confira sua senha atual e tente novamente.",
  senha: "Não foi possível alterar a senha. Tente novamente.",
  preferencia: "Não foi possível concluir o primeiro acesso. Tente novamente.",
};

export default async function FirstAccess({ searchParams }: {
  searchParams: Promise<{ erro?: string; status?: string }>;
}) {
  const { supabase, membership, userId } = await requireHubMembership();
  const { seen } = await getFirstAccessStatus(supabase, userId);
  const { erro, status } = await searchParams;
  const changed = status === "senha-salva";

  return (
    <section className="auth" aria-labelledby="password-title">
      <h1 id="password-title">{seen ? "Alterar senha" : "Primeiro acesso"}</h1>
      {changed ? <p role="status">Sua senha foi alterada. Continue para acessar o painel.</p> :
        <p>{seen ? "Defina uma nova senha para sua conta." : `${membership.display_name}, você pode trocar a senha temporária agora ou continuar para o painel.`}</p>}
      {erro && Object.hasOwn(messages, erro) && <p role="alert" className="notice">{messages[erro]}</p>}
      {!changed && <form action={changePassword}>
        <label>Senha atual
          <input type="password" required name="current_password" maxLength={256} autoComplete="current-password" />
        </label>
        <label>Nova senha
          <input type="password" required name="new_password" minLength={12} maxLength={72} autoComplete="new-password" />
        </label>
        <label>Confirme a nova senha
          <input type="password" required name="confirm_password" minLength={12} maxLength={72} autoComplete="new-password" />
        </label>
        <SubmitButton pendingLabel="Alterando senha…">Alterar senha</SubmitButton>
      </form>}
      {seen ? <nav className="filters"><Link href="/perfil">Voltar ao meu perfil</Link></nav> :
        <form action={continueToDashboard}>
          <SubmitButton className="quiet" pendingLabel="Abrindo painel…">{changed ? "Ir para o painel" : "Continuar por agora"}</SubmitButton>
        </form>}
      <form action={signOut}><SubmitButton className="quiet" pendingLabel="Saindo…">Sair</SubmitButton></form>
    </section>
  );
}
