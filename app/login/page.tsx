import { getSupabaseConfig } from "../../lib/supabase/config";
import { signIn } from "./actions";
import { SubmitButton } from "../components/submit-button";

const messages: Record<string, string> = {
  dados: "Confira o e-mail e a senha.",
  acesso: "Não foi possível entrar. Confira suas credenciais e tente novamente.",
  sessao: "Entre novamente com sua senha atual para poder alterá-la.",
  equipe: "Sua conta não tem acesso ativo ao Hub.",
};

export default async function Login({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  const configured = Boolean(getSupabaseConfig());

  return (
    <section className="auth" aria-labelledby="auth-title">
      <h1 id="auth-title">Acesse o 2Type Hub</h1>
      <p>Painel interno de demandas da equipe.</p>
      {erro && Object.hasOwn(messages, erro) && <p role="alert" className="notice">{messages[erro]}</p>}
      {!configured && <p role="status" className="notice">A autenticação do Hub ainda não foi configurada.</p>}
      <form action={signIn}>
        <label>E-mail<input type="email" name="email" required maxLength={254} autoComplete="username" disabled={!configured} /></label>
        <label>Senha<input type="password" name="password" required maxLength={256} autoComplete="current-password" disabled={!configured} /></label>
        <SubmitButton pendingLabel="Entrando…" disabled={!configured}>Entrar</SubmitButton>
      </form>
    </section>
  );
}
