# Groceries
Compras simples, juntos. PWA React/TypeScript + Carbon, Worker e D1.
## Desenvolvimento
Node.js 22.19+ (com node:sqlite), npm ci, npm run dev. Vite inicia uma API local isolada com SQLite e usuário fictício, sem credenciais nem conexão de produção.
```sh
npm ci
npm run dev
npm test
npm run typecheck
npm run build
npm run storybook
```
## Deploy Cloudflare
1. D1 **groceries-db** criado e vinculado no Wrangler. Nunca usar workout-db.
2. Criar app Access self-hosted para groceries.marcelobiondo.com.br, com OTP de e-mail e política para pessoas autorizadas (a política inicial é a mesma do Workout). Para convidados externos, configure uma política adicional dedicada ao Groceries, sem ampliar a do Workout. Configure `ACCESS_TEAM_DOMAIN` (URL https do time) e `ACCESS_AUD` (AUD exclusivo do app) no Worker. Não reutilize AUD do Workout. O Worker verifica JWT e associa permissões de cada lista ao e-mail verificado.
3. O esquema inicial foi aplicado no D1 pelo painel; a migração é idempotente. Para registrar/aplicar migrações: `npx wrangler d1 migrations apply groceries-db --remote`. Build: `npm run build`; deploy: `npm run deploy`. O custom domain está declarado no Wrangler. Para Git integration: build `npm run build`, deploy `npm run deploy`; aplicar migração antes do primeiro uso.
4. Testar login, criação, compartilhamento e instalação no celular. API falha fechada se Access não estiver configurado. Nenhuma credencial é versionada. Opcionalmente, configure o segredo `PROFILE_NAMES` com um objeto JSON de e-mails autenticados e nomes de exibição (ex.: `{"pessoa@example.test":"Pessoa"}`). A configuração não altera permissões.
## Sobre compartilhamento
Adicione o e-mail do convidado e envie o link. O convite não envia um e-mail por si só; o convidado precisa passar pela política Access. Somente participantes têm acesso às listas. Sincronização em primeiro plano a cada 5 segundos. O service worker não armazena dados privados ou habilita alterações offline.

## Ordenação manual
Antes da publicação da ordenação, aplique `migrations/0002_item_positions.sql` no D1 (migração idempotente). Itens existentes mantêm a ordem original; novos itens entram no final. A ordem dos participantes é sincronizada e preservada ao repetir compras.

## Recorrência e valores
Aplique também `migrations/0003_recurrence_purchase_totals.sql` antes do deploy. A migração é idempotente, preserva as listas e compras existentes e assume frequência mensal nas listas recorrentes anteriores sem intervalo configurado. Compras anteriores sem valor continuam exibindo "Sem valor". O lembrete na home usa a última compra concluída e o calendário de São Paulo.

### Notificações Web Push
- Aplique `0004_web_push.sql` e `0005_shared_item_push.sql` antes de publicar.
- Preferências (engrenagem) → Notificações → ativar neste dispositivo; aceite a solicitação do navegador. O botão de teste envia uma mensagem apenas para o aparelho inscrito.
- No iOS/iPadOS 16.4+, abra o PWA instalado na Tela de Início; o navegador e o sistema precisam permitir notificações.
- As inscrições e a identidade VAPID de cada app são geradas/guardadas no banco D1 privado. Não copie as chaves para o repositório nem registre os endpoints em logs. A API só revela a chave pública e exige a identidade Cloudflare Access. Não remova a chave persistida: os dispositivos precisariam se inscrever novamente.
- A rotina Cron roda às 12h UTC (9h em São Paulo), verificando listas recorrentes de participantes inscritos a partir de 3 dias antes da próxima revisão. Envia uma vez por ciclo e dispositivo; ignora listas com compra em andamento. Falhas transitórias são tentadas no próximo dia. Inscrições expiradas são removidas. Desligar no menu cancela apenas o aparelho atual.

- Adições em listas compartilhadas: outros participantes com push ativo recebem um único aviso por autor, lista, compra e dispositivo após 2 minutos sem novas adições (a janela máxima de agrupamento é de 5 minutos, com verificação a cada minuto). Até três itens aparecem por nome; quatro ou mais, pela quantidade. A notificação abre a lista. Sem notificar o autor, listas privadas, itens apagados, compras concluídas ou itens reaproveitados de um ciclo anterior. A fila é transacional, respeita a revogação da participação e desativação do dispositivo, expira após uma hora e não reenvia em caso de entrega incerta para evitar duplicatas.

### Central de notificações
- Aplique também `0006_notification_center.sql` antes do deploy. O sino exibe a quantidade de avisos não lidos e abre o histórico da conta (compartilhamento, revisão de compras e testes). Abrir a central marca todos os avisos anteriores como lidos; os novos avisos são sincronizados em primeiro plano. O histórico independe da inscrição push de cada aparelho, começa a partir desta versão e não recupera pushes antigos. Links de listas sem acesso voltam à home.
