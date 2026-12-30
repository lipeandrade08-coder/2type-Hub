# 2Type Hub

Base local do PWA interno de demandas da 2Type. O projeto tem repositório e configuração de banco próprios.

## Origem

O [PR #1 do CRM da 2Type](https://github.com/lipeandrade08-coder/2type/pull/1) serviu de base no commit `67f4aeb22f2386589fcbcecab9b4782ee46e2341`. O Hub reaproveita o cabeçalho, as cores e a estrutura do login de `crm/index.html` e `crm/style.css`. A lista de demandas e as duas visões foram adaptadas para Next.js e um esquema próprio de organizações, entregas e tarefas.

## Desenvolvimento local

Pré-requisitos: Node.js 22 ou superior, npm e Docker.

1. Execute `npm ci` e `npx supabase start`.
2. Copie `.env.example` para `.env.local`. Preencha a URL e a chave publicável locais a partir de `npx supabase status`.
3. No Supabase Studio local, crie contas fictícias em Authentication, com e-mails confirmados, e uma organização em `organizations`. Vincule os UUIDs em `memberships` com papel `owner` ou `collaborator`.
4. Cadastre uma entrega e suas tarefas de teste com a mesma organização e atribua cada tarefa a um dos membros.
5. Execute `npm run dev` e abra http://localhost:3000. Use as contas cadastradas para testar a visão de gestão e a visão individual.

O cadastro público está desabilitado. Os fluxos de convite, recuperação e gestão de contas no Hub serão implementados na Fase 1. As tabelas são somente leitura para contas autenticadas nesta etapa.

## Verificação

`npm run lint`, `npm run build` e `npm run typecheck`.

“2Type Hub” é o nome de trabalho. Domínio, administradores reais e política operacional seguem pendentes para confirmação com a gestão antes do uso pela equipe.
