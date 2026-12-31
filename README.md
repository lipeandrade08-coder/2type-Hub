# 2Type Hub

Base do PWA interno de demandas da 2Type. O Hub tem repositório próprio e usa tabelas com prefixo `hub_` no projeto Supabase compartilhado com o Alva.

## Origem

O [PR #1 do CRM da 2Type](https://github.com/lipeandrade08-coder/2type/pull/1) serviu de base no commit `67f4aeb22f2386589fcbcecab9b4782ee46e2341`. O Hub reaproveita o cabeçalho, as cores e a estrutura do login de `crm/index.html` e `crm/style.css`. A lista de demandas e as duas visões foram adaptadas para Next.js e um esquema próprio de organizações, entregas e tarefas.

## Desenvolvimento local

Pré-requisitos: Node.js 22 ou superior, npm e Docker.

1. Execute `npm ci` e `npx supabase start`.
2. Copie `.env.example` para `.env.local`. Preencha a URL e a chave publicável locais a partir de `npx supabase status`.
3. No Supabase Studio local, crie contas fictícias em Authentication, com e-mails confirmados, e uma organização em `hub_organizations`. Vincule os UUIDs em `hub_memberships` com papel `owner` ou `collaborator`.
4. Cadastre uma entrega e suas tarefas de teste com a mesma organização e atribua cada tarefa a um dos membros.
5. Execute `npm run dev` e abra http://localhost:3000. Use as contas cadastradas para testar a visão de gestão e a visão individual.

O cadastro público está desabilitado no ambiente local. As tabelas do Hub são somente leitura para contas autenticadas nesta etapa.

## Supabase compartilhado

- O projeto oficial em `2type-hub.vercel.app` tem configuração padrão para o Supabase do Alva. Para sobrescrever a configuração ou usar outro ambiente, defina `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` em conjunto. Use somente a chave publicável.
- O Hub compartilha o catálogo de usuários e as credenciais do Supabase Auth. A sessão do aplicativo usa um cookie próprio, e as permissões do Hub dependem de um vínculo ativo em `hub_memberships`.
- Para o piloto, vincule somente contas já existentes e confirmadas, com autorização das pessoas responsáveis pelo Hub. Criar uma conta ou confirmar um novo e-mail no projeto pode disparar rotinas do Alva. Crie contas fictícias no Supabase local para testar cadastro e isolamento.
- A migração do Hub atua apenas nas tabelas `hub_*`. Mantenha os objetos e as configurações do Alva ao operar o Hub.
- Desativar o vínculo no Hub retira o acesso ao Hub. A conta compartilhada continua sujeita às regras do Alva.

## Gestão de tarefas

Donos, que administram o Hub, podem criar, atribuir, editar, avisar, cancelar ou excluir demandas. O cancelamento exige motivo, avisa o responsável e mantém a demanda no histórico. A exclusão exige motivo e confirmação, retira a demanda das listas, da agenda e dos relatórios e registra autor, data e motivo em **Histórico → Excluídas**. A mudança de responsável ou de prazo pede justificativa e entra no histórico. Colaboradores veem as tarefas atribuídas a eles e podem concluir tarefas de produção. Atribuições, alterações, cancelamentos e lembretes aparecem nas notificações do Hub. O fluxo atual não envia push nem e-mail.

## Uso no celular

A navegação inferior dá acesso ao painel, Marketing, conversas, avisos e perfil. Cada colaborador tem uma conversa privada compartilhada com os donos, atualizada enquanto está aberta. No perfil é possível editar nome de exibição, apresentação e foto, sem alterar papéis.

Para ativar Web Push, abra **Meu perfil → Avisos no celular**. No iPhone, instale primeiro na Tela de Início. Os avisos são enviados por dispositivo e levam à caixa de notificações. Prazos próximos são avisados uma vez, até duas horas antes, e atrasos são avisados uma vez quando um prazo em aberto vence. O agendador em produção usa Supabase Cron e a função `hub-push`. O script de ativação está em `supabase/operations/enable-hub-push.sql`.

## Histórico e Marketing

**Histórico** mostra tarefas concluídas ou canceladas, com data de encerramento quando registrada. **Marketing** reúne a agenda mensal de vídeos, fotos e posts por cliente. Donos cadastram clientes e planos, agendam publicações e atribuem tarefas de produção. Prazo de produção e data de publicação são separados. Após concluir a produção, um dono pode registrar manualmente que o conteúdo foi publicado. A agenda não publica nas redes sociais. Cada cliente pode ter horários semanais recorrentes por formato, responsável e antecedência. A geração em lote exige confirmação da prévia e preserva as ocorrências já cadastradas.

## Primeiro acesso

Crie as contas autorizadas pelo painel Authentication do Supabase ou pela API administrativa oficial. Configure uma senha temporária exclusiva para cada pessoa e entregue-a por um canal privado. Vincule o UUID de cada conta à organização e ao papel autorizado em `hub_memberships`. Evite colocar senhas em commits ou mensagens do projeto.

No primeiro login, a pessoa pode definir uma nova senha ou seguir para o painel. O histórico do aviso fica em `hub_contact_preferences.first_access_seen_at` e não é usado para conceder permissões. Depois, a tela de troca fica em **Meu perfil → Alterar senha**. Como a autenticação é compartilhada, a nova senha vale também para o Alva se a mesma conta for usada lá.

## Meu perfil

Cada integrante com vínculo ativo pode salvar ou remover seus endereços de recuperação e notificações em `/perfil`. Eles ficam em `hub_contact_preferences` e só são acessíveis pelo respectivo usuário. Alterar esses endereços não altera o e-mail de login. Recuperação pelo endereço alternativo e notificações por e-mail dependem de verificação de titularidade e configuração de envio.

## Verificação

`npm run lint`, `npm run build` e `npm run typecheck`.

“2Type Hub” é o nome de trabalho. Domínio, administradores reais e política operacional seguem pendentes para confirmação com a gestão antes do uso pela equipe.

## Equipe e relatórios

Donos configuram setores e vinculam cada integrante ativo a um ou mais em **Equipe e setores**. Ao criar uma demanda, a gestão pode selecionar o setor do responsável e adicionar até seis links de trabalho. O cartão em **Minhas demandas** e no aviso de atribuição mostra instruções, prazo e links. O responsável usa **Iniciar tarefa** para registrar trabalho em andamento. Os relatórios consultam semanas de segunda a domingo no horário de Brasília e podem ser exportados em CSV. Donos veem a empresa, setores e pessoas. Colaboradores veem os próprios números e, quando vinculados, os totais de cada setor ao qual pertencem. Cada tarefa é atribuída a um setor no relatório e conta uma vez no total da empresa.

O número de pessoas em andamento conta integrantes ativos com ao menos uma tarefa aberta e iniciada. Conclusões no prazo usam a data de encerramento e o prazo da tarefa. Tarefas encerradas preservam o setor registrado no momento do encerramento. Tarefas antigas sem esse registro ficam em **Sem setor**.


**Captações e agendamentos em lote.** Em Marketing, a gestão pode agendar uma captação para um cliente e avisar o responsável automaticamente. A captação aparece na agenda do Hub e pode ser baixada como evento de calendário (ICS), sem sincronização posterior de alterações. Em Agendar conteúdo, o modo **Dias da semana** mostra as ocorrências do mês e aceita um horário de publicação para cada dia escolhido.


## Hoje e revisão de conteúdo

**Hoje** reúne as ações por responsável e as captações do dia no fuso de Brasília. Em Marketing, abra uma publicação em aberto e escolha **Ativar revisão nesta publicação**. Defina um revisor diferente de quem produz, o responsável pela publicação e o prazo de revisão entre o de produção e o de publicação. O produtor envia um link do Drive ou do Google Docs, o revisor aprova a versão ou devolve com comentários, e a pessoa designada registra o link após publicar. **Gargalos** mostra bloqueios, prazos, carga por pessoa e revisão por semana. Para o piloto, ative o fluxo nas publicações de um único cliente; os demais agendamentos seguem o processo atual.
