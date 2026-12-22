# Roadmap — Vida+ como app web (PWA) com edição segura pelo PC

Objetivo: publicar o Vida+ como site estático (PWA instalável no celular) a partir do repositório `Althp/VIDA-` (público), usando **GitHub Pages** para deploy, mantendo os dados no aparelho e permitindo sincronização opcional com uma pasta privada do Google Drive.

## Estado verificado em 18/12/2026

- A versão **1.8.0** foi integrada (PR #28, commit `48f236f`, CI #36 e deploy GitHub Pages #30 verdes em 18/12/2026). A **1.8.1** foi integrada (PR #29, commit `2bc5747`, CI #37 verde); deploy GitHub Pages #33 concluído com sucesso após PR documental #31. A versão 1.8.2 foi integrada (PR #33, commit `85f53e1`, CI #41, deploy #34 verdes); versão 1.9.0 em planejamento, sem implementação.
- App estático em `www/` (HTML/CSS/JS), sem servidor próprio e sem build obrigatório.
- Dados no `localStorage` do aparelho (chave `vidaplus.v2`, schema `version: 4`), com backup automático pré-migração em `vidaplus.autobackup`.
- PWA: `manifest.webmanifest` com caminhos relativos, ícones e `sw.js` (network-first, cache vinculado à versão).
- A sincronização P2P foi removida; a sincronização manual pelo Google Drive foi implementada. O Client ID OAuth está configurado em `www/js/drive-config.js`; em 17/12/2026, o usuário confirmou que a sincronização está funcionando muito bem no uso real.
- Acesso à sincronização e exibição do último horário concluído neste aparelho estão na tela inicial (PRs #9 e #10).
- Qualidade: `npm test` roda `tools/smoke-test.mjs` (85 testes) e `tools/ui-test.mjs` (28 testes com jsdom; inclui migração, sincronização, fechamento e consistência de versão).
- Preview local sem dependências: `npm run preview` (`tools/serve.mjs`, porta 3000).
- CI/Deploy: `.github/workflows/ci.yml` roda `npm ci` + `npm test` em Pull Requests; `.github/workflows/pages.yml` testa e publica `www/` no GitHub Pages a cada push na `main` (URL: `https://althp.github.io/VIDA-/`).
- Último deploy verificado: workflow #34 (`50303848767`), concluído com sucesso. O incidente de artefato do workflow #12 permanece registrado na Fase 2.
- Repositório: `https://github.com/Althp/VIDA-` (público; o código e o histórico são visíveis; os dados pessoais permanecem no aparelho, salvo quando o usuário opta por sincronizar com o Drive).
- Headers de segurança/cache para Cloudflare Pages em `www/_headers` (ignorado pelo GitHub Pages; útil se migrar para Cloudflare).
- iOS: workflow `.github/workflows/ios.yml` roda manualmente (`workflow_dispatch`), para não gastar minutos macOS a cada push.

## Princípios

1. **`main` é produção.** Nada é editado direto na `main`; toda mudança entra por branch + Pull Request.
2. **Sem teste e deploy verdes, sem publicação concluída.** O CI roda `npm test` em todo PR e o workflow de Pages precisa terminar com sucesso; teste verde isolado não comprova que a nova versão foi publicada.
3. **Dados primeiro.** Toda alteração de código deve preservar os dados já salvos no celular (schema versionado + backup antes de migrar).
4. **Publicação é reversível.** Na hospedagem atual (GitHub Pages), rollback = reverter commit na `main` e publicar novamente. Se o projeto migrar para Cloudflare Pages, também poderá usar o rollback do painel de deployments.
5. **Privacidade por padrão.** O app mantém os dados locais; sincronizar com Google Drive é opcional e iniciado pelo usuário. O repositório público não pode conter dados pessoais ou segredos.

## Fases

### Fase 1 — Repositório público e CI de qualidade

- [x] Criar repositório público no GitHub (`Althp/VIDA-`) e subir a `main` com `package-lock.json` (feito — commit inicial `fef11a8`).
- [x] Workflow `.github/workflows/ci.yml`: em `pull_request` roda `npm ci` + `npm test` (Node 20).
- [x] `npm run preview` no `package.json` (servidor local sem dependências em `tools/serve.mjs`).
- [x] Proteger a branch `main`: exigir PR e check de CI verde; bloquear push direto (Settings → Branches → Add rule).
- [x] `README.md`: URL do site no topo, como rodar local, como editar e como publicar.

Critério de aceite: PR de teste falha se algum teste quebrar; merge só com CI verde.

### Fase 2 — Deploy no GitHub Pages

- [x] Workflow `.github/workflows/pages.yml`: job `test` (`npm ci` + `npm test`) → job `deploy` na `main` (`actions/configure-pages`, `actions/upload-pages-artifact` com `www/`, `actions/deploy-pages`).
- [x] No GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
- [x] Workflow **Deploy GitHub Pages** rodou (testes verdes) e `https://althp.github.io/VIDA-/` carrega.
- [x] Testar no iPhone: abrir no Safari → Compartilhar → Adicionar à Tela de Início; conferir ícone, modo standalone, uso offline após a primeira visita e persistência após fechar.
- [x] Confirmar que funciona na subpasta `/VIDA-/` (manifest, ícones, `sw.js` e scripts com caminhos relativos — verificados).

Critério de aceite: site acessível em HTTPS, instalável, funcionando offline após a primeira visita e com o job de deploy concluído com sucesso a cada atualização da `main`.

Registro operacional: o workflow #12 apresentou falha transitória ao buscar o artefato de Pages; a repetição apenas do job de deploy terminou com sucesso. O estado atual está verde, mas futuras falhas precisam ser avaliadas pelo resultado do job `deploy`, não apenas pelo job `test`.

Observações:
- **Repositório público**: qualquer pessoa pode ver o código e o histórico. GitHub Pages está disponível para repositórios públicos no plano gratuito. Os dados cadastrados ficam localmente no aparelho, mas não publique dados pessoais em commits, issues ou no código.
- O GitHub Pages **não** aplica `www/_headers` e não tem preview por branch/PR nem rollback com 1 clique (rollback = `git revert` + push).
- Alternativa de hospedagem: **Cloudflare Pages** conectado ao mesmo repositório: Workers & Pages → Create → Pages → Connect to Git → framework None, build vazio, output `www`. Gera URL `https://<projeto>.pages.dev`, preview por branch/PR, rollback pela lista de deployments e aplica `www/_headers`. Se migrar para lá, trocar de URL = origem nova (exportar/importar dados).
- `https://althp.github.io/VIDA-/`, `https://<projeto>.pages.dev` e domínio próprio são origens diferentes: os dados do `localStorage` não são compartilhados (exportar/importar antes de trocar de URL).

### Fase 3 — Atualizações confiáveis da PWA

Problema: PWA instalada no celular pode continuar rodando o JS antigo em cache.

- [x] Versão do app visível em Ajustes (`APP_VERSION` em `www/js/core.js`), sincronizada com `package.json` e com o cache do `sw.js` — validado por teste automático.
- [x] Nome do cache do `sw.js` vinculado à versão (`vidaplus-<versão>`).
- [x] Aviso de atualização: ao detectar novo service worker (`updatefound` / `controllerchange`), mostrar toast "Nova versão disponível" com botão **Recarregar** (evita reload no meio de um lançamento).
- [x] Checagem de update ao voltar para o app (`visibilitychange`) e botão manual **Procurar atualização** em Ajustes (mostra "Você está na versão mais recente" ou avisa que atualização automática só existe no navegador/PWA).
- [x] Teste real: `1.1.1` publicada; o celular exibiu **Nova versão disponível → Recarregar** e atualizou.

Critério de aceite: após novo deploy, a PWA no iPhone oferece atualização e os dados permanecem intactos.

Fluxo ao lançar uma versão: `npm run bump -- minor` (ou `patch`/`major`/`X.Y.Z`) atualiza `package.json`, `package-lock.json`, `APP_VERSION` em `www/js/core.js` e `CACHE` em `www/sw.js` (ex.: `vidaplus-1.5.0`). O teste de consistência falha se esquecer algum.

### Fase 4 — Proteção de dados e edição pelo PC

- [x] **Backup automático pré-migração**: `loadDB()` salva uma cópia bruta do JSON anterior em `vidaplus.autobackup` quando detecta schema antigo, antes de normalizar; `importDBText` também guarda o estado atual antes de substituir; JSON inválido é preservado em `vidaplus.corrupt`.
- [x] Ajustes → **Restaurar backup automático** (quando existir, com confirmação), **Exportar backup** e dica com a data do último backup.
- [x] Lembrete de backup: `meta.lastBackupAt` marcado ao copiar/baixar o JSON; aviso discreto na Home e dica em Ajustes se nunca exportou ou se passou de 7 dias (`backupStale()`).
- [x] Schema versionado: testes cobrem migrações v1 → v3 e v2 → v3 (preservam contas e transações, inicializam fechamentos) e preservação do JSON corrompido.
- [x] Documentar o fluxo **editar dados no PC** (README → Publicar → Atualização, backup e rollback):
  1. No celular: Ajustes → Exportar (arquivo JSON).
  2. No PC: `npm run preview` e abrir `http://localhost:3000` → Ajustes → Importar o JSON.
  3. Editar os dados no PC (lançamentos, categorias etc.).
  4. Exportar de novo no PC e importar no celular (substitui os dados do celular — fazer por último; o backup automático guarda o estado anterior).
- [x] README deixa claro: dados de `localhost` e de `althp.github.io` são separados; só trafegam via exportar/importar.

Critério de aceite: atualização de schema preserva dados antigos; backup automático restaurável; fluxo PC ↔ celular documentado e testado.

### Fase 5 — Fluxo seguro para editar código no PC

Passo a passo do dia a dia:

```powershell
git checkout main
git pull
git checkout -b feat/minha-alteracao
# editar arquivos em www/...
npm test
npm run preview        # conferir em http://localhost:3000
git add .
git commit -m "feat: minha alteracao"
git push -u origin feat/minha-alteracao
```

1. Abrir Pull Request para `main`; o CI precisa passar.
2. Revisar o diff e o check de CI do PR; fazer merge (o `pages.yml` roda os testes e publica a `main`).
3. Testar no celular (abrir a PWA, confirmar aviso de nova versão e dados intactos).
4. Rollback, se necessário: `git revert <commit>` e push (o Pages republica o estado anterior). Com Cloudflare Pages também dá para usar Deployments → Rollback.

Regras de ouro:

- Nunca `git push --force` na `main`; nunca commitar `node_modules/`, `ios/` ou backups de dados reais.
- Uma alteração por branch/PR; mensagens claras (`feat:`, `fix:`, `docs:`).
- Releases: tag `vX.Y.Z` + registro no `CHANGELOG.md` (versão do app e do cache do SW juntas).
- Alterações que mudam o formato dos dados entram sempre com migração + teste.

Critério de aceite: qualquer mudança publicada passou por PR com CI verde, foi testada em preview e tem rollback em 1 clique/comando.

### Fase 6 — Extras (opcional, depois do fluxo estável)

- [x] Hardening básico: `www/_headers` para Cloudflare Pages (nosniff, Referrer-Policy, Permissions-Policy, revalidação de cache, `sw.js` sem cache) — sem efeito no GitHub Pages.
- [x] ~~Restringir acesso ao site~~ (dispensado — site público é aceitável; sem dados pessoais expostos, pois tudo fica no aparelho).
- [ ] Domínio próprio (lembrar: trocar de origem = perda de acesso aos dados antigos; exportar/importar antes).
- [x] Automatizar versão: `tools/bump-version.mjs` (`npm run bump -- minor`) atualiza `package.json`, `package-lock.json`, `www/js/core.js` e `www/sw.js`; aceita `patch`/`major`/`X.Y.Z` e `--dry-run`.
- [x] Exportar CSV também no PC: `tools/export-csv.mjs` (`npm run csv -- backup.json [saida.csv]`, ou `-` para stdin) reproduz exatamente o CSV do app a partir do backup JSON; validado por teste de paridade no smoke test.

### Fase 7 — Sincronização pelo Google Drive

Objetivo: usar a conta Google para manter cópias dos dados do PC e do celular na pasta privada **Vida+**, sem P2P, Sheets ou AppSheet.

- [x] Remover os controles, scripts e dependências de pareamento P2P.
- [x] Preparar OAuth no navegador com escopo `drive.file`; o token não é persistido no app.
- [x] Criar automaticamente a pasta Vida+ e guardar um snapshot JSON por aparelho.
- [x] Mesclar por ID, preservar backup local antes da aplicação e propagar exclusões por tombstones.
- [x] Criar testes simulados de dois aparelhos, conflito, exclusão e backup local.
- [x] Configurar o OAuth Client ID do Google Cloud e publicar o identificador público em `www/js/drive-config.js` (PR #7; sem client secret).

Registro operacional (17/12/2026): o usuário relata que a sincronização está funcionando muito bem no uso real e confirmou que todos os cenários de validação listados abaixo já foram testados. No teste de lançamentos em aparelhos diferentes, despesas e receitas foram mescladas após sincronizar, sem perda percebida. Registro baseado na confirmação do usuário; os modelos e versões dos aparelhos e os resultados detalhados por cenário não foram informados.

- [x] Validar em aparelhos reais o primeiro login e a autorização `drive.file` nos dois dispositivos.
- [x] Validar a primeira sincronização: criação da pasta Vida+, gravação de um snapshot por aparelho e combinação de registros que existam somente em cada lado.
- [x] Validar alterações nos dois sentidos: criar, editar e excluir registros; confirmar que exclusões são propagadas por tombstones.
- [x] Validar conflito: editar o mesmo registro nos dois aparelhos antes de sincronizar; confirmar a regra de desempate e que o registro resultante aparece nos dois lados após nova sincronização.
- [x] Validar falha e recuperação: ficar sem internet, receber erro do Drive, expirar ou revogar a autorização; confirmar mensagem clara, ausência de falso sucesso, nova autorização quando necessária e preservação/restauração do backup local.
- [x] Confirmar que o horário de última sincronização só avança após upload concluído com sucesso em cada aparelho.

Critério de aceite da fase 7: todos os cenários acima foram testados e confirmados pelo usuário como concluídos; o relato registra a data e o resumo da mesclagem sem perda percebida. Modelos, versões e resultados detalhados por cenário não foram fornecidos.

Limitações atuais: atualizar todos os aparelhos antes de utilizar novos formatos; versões antigas não conhecem as novas coleções. Sincronização manual; exige internet e autorização Google em cada aparelho. Não há backend próprio. Cada aparelho grava seu arquivo para reduzir sobrescritas concorrentes. A validação automatizada simulada não substitui os testes reais descritos acima.

## Limitações conhecidas da PWA (iOS)

- Sem lembretes em segundo plano nem notificações agendadas confiáveis no iOS para PWA (isso funciona no IPA com `@capacitor/local-notifications`; o lembrete web só aparece com o app aberto).
- "Limpar dados do site" no Safari apaga o `localStorage` do app: por isso backups exportados periodicamente.
- Haptics nativos (vibração) só no IPA; na PWA vale `navigator.vibrate` quando suportado (iOS não suporta).
- Cada origem (`localhost`, `althp.github.io`, `*.pages.dev`, domínio próprio) tem armazenamento próprio e isolado.

## Pendências identificadas na revisão visual

- [x] Corrigir o ícone de nuvem ausente no cartão de sincronização da tela inicial. O sprite agora define `i-cloud`, usado por `home.js`; regressão coberta no teste de interface.

## Prioridades escolhidas para execução

### Prioridade 1 — Revisão responsiva e acessibilidade

- [x] Revisar layout e navegação em Chromium remoto nos viewports 320 × 568, 390 × 844, 768 × 1024 e 1440 × 900. A largura do documento permaneceu igual à do viewport, sem rolagem horizontal da página. No celular, as abas financeiras rolam dentro da própria barra (sem alargar a página) e têm 44 px de altura; no tablet e desktop não há overflow da barra. A navegação por seta alterou a aba selecionada e moveu o foco. O botão flutuante ficou dentro do viewport; o conteúdo final manteve cerca de 126 px de espaço antes da navegação fixa. A árvore de acessibilidade do navegador expôs os papéis e estados ARIA das abas e do painel.
- Critério de aceite verificado nos viewports acima: sem overflow horizontal da página; controles principais dentro da tela; navegação por teclado funcional; abas com 44 px de altura; roles e estado selecionado disponíveis na árvore de acessibilidade.
- Limite do registro: validação em navegador Chromium com viewports emulados; não comprova comportamento de toque em aparelho físico, Safari/iOS ou leitura por VoiceOver/TalkBack.

### Prioridade 2 — Fechamento e comparação financeira

- [x] **Fechamento diário e conciliação por conta:** escolher a data e informar o saldo real de cada conta; comparar com o saldo calculado dos lançamentos até a data; mostrar diferença por conta; permitir corrigir o fechamento sem duplicar registros; sincronizar os dados entre aparelhos pelo Google Drive.
- [x] **Fechamento e comparação mensal:** comparar receitas, despesas e resultado com o mês anterior; no mês corrente comparar o mesmo número de dias; exibir saldos calculados por conta na data de corte.
- Critério de aceite implementado: migração com backup prévio, persistência, atualização idempotente, comparações por conta/data e coleção integrada à sincronização existente.
- Limite funcional: diferença identifica conta e valor a investigar, mas não aponta o lançamento exato sem importação do extrato. Nenhum ajuste ou lançamento é criado automaticamente.

### Prioridade 3 — Modelos de lançamentos frequentes

- [x] Criar, editar e excluir modelos para despesas e receitas com descrição, valor, categoria e conta.
- [x] Usar um modelo abre o formulário de novo lançamento preenchido; o usuário pode revisar ou alterar os campos e precisa confirmar antes de salvar. O modelo não cria um lançamento automaticamente nem funciona como recorrência.
- [x] Sincronizar modelos pelo Google Drive usando a mesclagem por ID existente; schema v4 preserva os dados atuais com backup automático prévio da migração.
- Critério de aceite implementado: edição da lista de modelos, preenchimento de novo lançamento sem persistência automática e dados disponíveis para mesclagem entre dispositivos.

### Prioridade 4 — Projeção de fluxo de caixa

- [x] Alternar entre projeções de 30 e 90 dias, com saldo atual, saldo estimado por conta e total, menor saldo previsto, gráfico e lista de movimentos considerados.
- [x] Calcular o saldo inicial a partir do último fechamento informado e dos lançamentos posteriores; sem fechamento registrado, usar os lançamentos até hoje.
- [x] Considerar lançamentos futuros cadastrados e contas fixas recorrentes ativas; limitar a projeção ao período selecionado e ignorar ocorrências recorrentes já materializadas naquele mês.
- [x] Manter a projeção somente de leitura: não cria, altera ou sincroniza lançamentos gerados pela simulação.
- Critério de aceite implementado: horizonte de 30/90 dias, transferências refletidas nas contas de origem/destino, ausência de duplicação das contas fixas já lançadas e separação entre lançamentos futuros cadastrados e recorrências estimadas.
- Limite funcional: a projeção só estima movimentos futuros já cadastrados como lançamentos ou recorrências; não prevê valores futuros a partir do histórico nem garante disponibilidade dos valores.

## Etapa de estabilização — antes da Prioridade 5

Estado: versão 1.6.2 integrada, CI #33 e deploy #27 verdes; validação física Safari/iPhone permanece pendente. Correção emergencial 1.6.3 publicada no deploy #28; ainda requer teste real em navegador novo. A versão 1.7.0 teve 82 testes locais; a proposta 1.8.0 possui 69 testes de núcleo e 19 de interface (jsdom) aprovados localmente.

- [x] Reconciliar ROADMAP, README, CHANGELOG, schema, contagem real dos testes e versão proposta. Registrar o estado do deploy após integração.
- [x] Adicionar testes dedicados aos modelos: criar, editar, excluir, preencher formulário sem gravar lançamento, cancelar, confirmar, persistir e mesclar entre dispositivos.
- [x] Adicionar testes dedicados à projeção de 30/90 dias: saldo inicial com e sem fechamento, datas-limite, receitas/despesas, transferências, recorrências já materializadas, saldo mínimo e ausência de mutações nos dados.
- [x] Validar migração v3 → v4, backup e restauração, preservação de registros e mesclagem de snapshots v3/v4 em Drive simulado. Bloquear snapshots de schema futuro e gravação quando o backup pré-migração não for confirmado. Limite: clientes antigos já instalados não recebem essa proteção até atualizar; validar em aparelhos reais antes de considerar o cenário concluído operacionalmente.
- [x] Revisar o calendário: corrigida a seleção fora do mês exibido durante navegação, grade e cabeçalhos alinhados com colunas iguais, indicação acessível de seleção/hoje e validação de datas impossíveis. Testes jsdom verificam ano bissexto, alinhamento lógico, troca de mês, lista de eventos/tarefas e seleção. Verificação visual física no iPhone permanece pendente.
- [x] Corrigir regressão da primeira sincronização relatada em 18/12/2026: defaults não editados de contas/categorias não vencem registros personalizados; distinguir alterações intencionais; preservar lançamentos, exclusões e backups. Testes simulados aprovados; versão 1.6.3 publicada, validação real pendente. Não restaurar automaticamente valores já sobrescritos e atualizar todos os aparelhos.
- [ ] Revalidar interface em Safari/PWA no iPhone, incluindo interação por toque e acessibilidade, e registrar navegador, versão e cenários efetivamente testados.

Critério de aceite: testes dedicados aprovados, nenhuma perda ou duplicação de registros nos cenários testados, calendário verificado, documentação reconciliada, CI e deploy verdes. Não declarar testes físicos concluídos sem evidência. Preservar o funcionamento offline, o Drive e os dados existentes.

## Próximas prioridades aprovadas

### Prioridade 5 — Central de segurança da sincronização

Estado: implementada na versão 1.7.0, integrada no PR #27, deploy #29 verde; testes reais de OAuth/iPhone permanecem pendentes.

- [x] Central acessível pelo atalho de sincronização: último envio confirmado, autorização atual, alterações locais, arquivos dos aparelhos observados, versão/schema quando disponível, alertas e erros verificáveis.
- [x] Histórico local limitado a 30 operações; resumo das últimas 5 anteriores no snapshot privado por aparelho, contagens recebidas/enviadas e divergências por coleção/ID. Não representar divergência como prova de concorrência simultânea.
- [x] Backups locais versionados (até 3 rotativos + backup automático anterior), exportação, prévia comparativa e recuperação seletiva com confirmação, validação de dependências e proteção contra prévia desatualizada. Sem apagar registros não selecionados; falha de backup bloqueia aplicação.
- [x] Sincronização automática opcional a cada minuto em primeiro plano, inicialmente desativada, com internet e token válido em memória; não solicita autorização automaticamente, pausa em formulários/recuperações, bloqueia operações sobrepostas e falhas estruturais; botão manual permanece. Web Locks entre abas quando disponível, proteção por instância e verificação de dados locais alterados em outra aba.
- [x] Testes simulados de falha de upload/retry, backup indisponível, divergências, autorização expirada, offline/oculto/ocupado, recuperação seletiva, dependências, retenção, versões e paginação.
- [ ] Validar em iPhone e PC reais: autorização, opção automática em primeiro plano, troca de dispositivo, falha de rede, recuperação e compatibilidade de versões.

Critério de aceite: dois aparelhos conseguem sincronizar, recuperar e identificar erros sem sobrescrita silenciosa nos cenários validados; horário de sucesso só avança após upload; controles manuais funcionam; CI e deploy verdes. Divergências mantêm a regra existente de mesclagem por carimbo; recuperação de versões antigas é limitada aos backups disponíveis e exportados.

### Prioridade 6 — Importação de extratos bancários CSV/OFX (adiada)

Estado: adiada por decisão do proprietário em 18/12/2026; fora do escopo da versão 1.8.0 e sem previsão. Retomar somente mediante nova autorização; a exportação CSV existente permanece disponível.

- [ ] Importar arquivos localmente, mapear colunas, datas, valores e conta bancária.
- [ ] Pré-visualizar lançamentos, identificar possíveis duplicatas e permitir seleção/correção antes da confirmação.
- [ ] Integrar importação à conciliação diária por conta, preservando lançamentos existentes, histórico e saldos.
- [ ] Gerar backup antes da aplicação e disponibilizar recuperação; não transmitir extratos a servidores externos.

Critério de aceite: importação confirmada apenas pelo usuário; repetir o mesmo extrato não cria duplicatas inadvertidamente; divergências são verificáveis por conta e data.

### Prioridade 7 — Sugestões de categoria e conta

Estado: implementada na versão integrada 1.8.0; sugestões por descrição normalizada, tipo e frequência do par válido; empate abstém, parcelas da mesma compra contam uma vez e aplicação explícita somente ao formulário novo.

- [x] Usar descrições, tipos e histórico de lançamentos para sugerir categorias e contas válidas, sem alterar registros anteriores.
- [x] Permitir revisão, alteração ou rejeição da sugestão antes de salvar; nunca gravar automaticamente.
- [x] Preservar privacidade: processamento local, sem serviços externos ou custos adicionais.

Critério de aceite: sugestões coerentes com o histórico, editáveis, sem persistência antes da confirmação.

### Prioridade 8 — Painel inicial personalizável

Estado: implementada na versão integrada 1.8.0; seis cartões opcionais, preferências locais por aparelho em chave separada da base financeira. Alertas de backup e atalho Drive não são configuráveis.

- [x] Escolher, reordenar e ocultar cartões e indicadores do início; manter navegação simples no iPhone e desktop.
- [x] Preservar visibilidade dos alertas essenciais de segurança/backup e acesso rápido à sincronização.
- [x] Salvar preferências localmente e oferecer restauração do padrão.

Critério de aceite: preferências persistem após fechar e reabrir o app, sem ocultar alertas críticos nem alterar dados financeiros.

### Prioridade 9 — Controle de zoom e gestos no app

Estado: mitigação implementada na versão integrada 1.8.0 (fontes de campos em toque e touch-action de botões; viewport mantém pinça e zoom normal). Validação física Safari/PWA permanece pendente; não afirmar conclusão integral antes dela.

- [ ] Reproduzir e verificar em iPhone físico as ampliações relatadas (foco, toque duplo e pinça); inspeção CSS e testes estáticos realizados.
- [x] Corrigir ampliações acidentais no escopo necessário, mantendo o zoom intencional do navegador/sistema ou alternativa equivalente para ampliação de texto; não bloquear zoom global indiscriminadamente.
- [ ] Validar interação por toque, leitura, acessibilidade e navegação no Safari/PWA.

Critério de aceite: ampliação involuntária corrigida sem regressão de acessibilidade ou perda de funcionalidade.

### Prioridade 10 — Visual premium e layouts adaptativos por dispositivo (VIDA+ Glass)

Estado: **Aurora escolhida pelo proprietário em 20/12/2026; fundação P10.1 integrada (PR #45); P10.2 integrada (PR #46); V4 1.9.4 (P10.5) publicada via PR #53 e deploy 50696704760; verificações físicas pendentes**. Incluída por solicitação do proprietário em 18/12/2026. Inspirar-se nos princípios de vidro translúcido, profundidade e materiais fluidos do ecossistema Apple, com identidade visual própria VIDA+, sem copiar interfaces proprietárias, ícones ou ativos Apple. Preservar a experiência e o motor de dados existentes.

#### P10.1 — Sistema visual premium

**Candidata Aurora:** tokens, superfícies, controles, estados e acessibilidade base implementados exclusivamente em CSS; 343 testes locais aprovados, incluindo cinco novos específicos. Ver [documentação](docs/VIDA-GLASS-AURORA-P10.1.md). CI aprovado e PR #45 integrado; testes físicos pendentes; não alterar schema ou política de release.
- [ ] Definir design tokens para superfícies translúcidas, bordas luminosas discretas, sombras suaves, hierarquia tipográfica, cores semânticas e espaçamentos; temas claro e escuro coerentes.
- [ ] Criar componentes originais e reutilizáveis para cartões, navegação, botões, formulários, gráficos, modais, calendários, alertas e estados de carregamento/erro/vazio; priorizar leitura de saldos, valores e avisos.
- [ ] Usar transparência e desfoque somente onde agregam valor; fallback sólido quando o navegador não suporta o efeito, contraste acessível (WCAG 2.2 AA como meta), foco visível e respeito a preferências de movimento reduzido. Não bloquear zoom intencional.

#### P10.2 — Layout celular (mobile-first)

**Aurora mobile (20/12/2026, PR #46 integrado, versão candidata 1.9.1):** navegação inferior flutuante, atalho Drive em todas as áreas V4, zonas seguras, ações e formulários responsivos, calendário e tratamento progressivo de viewport durante edição. 345 verificações locais aprovadas (93 smoke, 30 UI, 217 módulos, 5 preflight); prévia privada com dados fictícios. Ver [documentação](docs/VIDA-GLASS-AURORA-P10.2.md). Inspeção da prévia em navegador realizada; matriz geométrica em aparelho/emulação e teclado Safari real ainda pendentes. Nenhuma publicação produtiva ou alteração na migração V5.
- [ ] Barra inferior de navegação, ações rápidas alcançáveis pelo polegar, cartões em coluna, formulários e modais ajustados à tela e áreas seguras do iPhone/PWA, calendário legível e sincronização sempre acessível.
- [ ] Garantir leitura e ações sem rolagem horizontal involuntária, com alvos de toque adequados; teclado virtual e orientação retrato/paisagem testados.

**Ajuste PWA pré-publicação:** verificação de atualização informa separadamente offline, ausência de registro, download, espera, erro e ausência de atualização disponível no servidor. Mantém atualização não forçada, versão candidata 1.9.1 e gate de distribuição intactos.

#### P10.3 — Layout tablet
**1.9.2 — implementação:** navegação lateral adaptativa, Drive permanente, duas colunas em início/agenda/resumo financeiro a partir de 1024 px, modais e teclado adaptados. Sem alterações em dados, V5 ou distribuição. 342 testes locais aprovados; matriz geométrica automatizada preparada, não executada por ausência de binário Chromium funcional. Verificações físicas de iPad continuam pendentes.
- [x] Navegação lateral compacta ou adaptativa conforme largura e orientação; grades de dois painéis quando houver espaço, podendo exibir resumo + agenda ou lista + detalhe, sem sacrificar a ergonomia por toque.
- [ ] Validar retrato e paisagem, inclusive iPad em janela dividida; manter teclado, toque e acessibilidade.

#### P10.4 — Layout PC
**1.9.3 — implementação:** comparação explícita da versão local com o worker publicado, sem confundir candidato no GitHub com produção; cabeçalho desktop com busca global, sincronização e horário local, novo registro, navegação persistente e painéis financeiros adaptados. Sem alteração de lógica ou dados; validação geométrica real em navegador continua pendente.
- [x] Navegação lateral persistente quando houver espaço, cabeçalho com busca e sincronização, painéis de múltiplas colunas, tabelas e gráficos aproveitando a largura, listas e detalhes lado a lado onde fizer sentido.
- [ ] Suporte a mouse, teclado, redimensionamento da janela, foco e zoom; não ampliar artificialmente o layout de celular.

**Publicação 1.9.3 (20/12/2026):** autorização expressa do proprietário para V4, aceitando pendências físicas sem declará-las concluídas. Exceção exclusiva da versão 1.9.3, sem liberar V5; CI, preflight V4 e deploy em main continuam obrigatórios. Nenhuma mudança no código produtivo, namespace ou dados nesta autorização.

#### P10.5 — Implementação e validação (1.9.4 autorizada)
- [x] Uma única aplicação responsiva, sem duplicar lógica financeira ou armazenamento; pontos de quebra < 768 px, 768–1199 px e >= 1200 px.
- [x] Identidade Aurora escolhida; fundamentos, celular, tablet e PC implementados em PRs separados.
- [x] Consolidação técnica: nome acessível de diálogos, contenção e restauração de foco, proteção de modais recém-abertos, redução de transparência, alto contraste e quebra de títulos longos.
- [x] Versionamento consistente; autorização de distribuição anterior não é herdada em novos incrementos. V4 ativo, V5 desativada e regras financeiras e armazenamento preservados.
- [ ] Validar visualmente em 320, 375/390, 768, 1024, 1280, 1440 e 1920 px; Safari/iPhone físico, iPad quando disponível, Chrome/Edge desktop, tema claro/escuro, teclado, toque, zoom, desempenho e carregamento offline. Verificações não comprovadas permanecem pendentes.
- [x] Aprovação específica do proprietário em 20/12/2026 para publicar a 1.9.4 após apresentação do PR #53 e das pendências físicas. Exceção restrita à 1.9.4, sem ativação V5.
- [x] PR #53 mesclado e deploy 50696704760 concluído com CI, preflight V4 e publicação verdes. Versão servida no iPhone ainda não confirmada.

Critério de aceite: experiência visual responsiva, sem regressões funcionais, perda de dados ou ocultação de segurança. CI verde e autorização específica antes do deploy.

### Prioridade 11 — Auditoria e módulo de cartões de crédito (alta; executar antes da implementação visual P10)

Estado: P11.1 integrada na 1.8.2; P11.2/P11.3 planejadas em detalhe no Ciclo 7; P11.4–P11.6 planejadas. Auditoria de 18/12/2026 sobre a versão 1.8.1, commit `67f2123` (PR #30 documental). Revisão de `core.js`, `finance.js`, `assistant.js`, `home.js`, `sync.js` e testes; blobs locais conferidos com GitHub. Simulações isoladas em VM com dados fictícios, sem acessar ou alterar dados reais. Suíte existente: 98/98 testes aprovados (75 núcleo, 23 interface). A suite genérica não comprova correção do domínio de cartões.

#### Achados comprovados

| Gravidade | Achado | Evidência e consequência |
| --- | --- | --- |
| Crítica | Pagamento da fatura pelo Assessor vira despesa comum | Compra fictícia de R$ 100 no cartão, seguida de “paguei a fatura do cartão Visa Teste R$ 100,00”, criou outra despesa de R$ 100 na primeira conta, sem baixar a dívida do cartão. O total caiu de R$ 900 para R$ 800 em vez de permanecer R$ 900. Uma transferência banco → cartão, por outro lado, preservou o total no teste. |
| Alta | Compras do Assessor não selecionam o cartão informado | “comprei tênis no cartão Visa Teste em 3x de 100” lançou três parcelas na conta bancária padrão; `defaultAccountId()` ignora o nome da conta no texto. |
| Alta | Valor total e valor de parcela são ambíguos | “comprei tênis por 100 reais em 3x no cartão Visa Teste” registrou 3 x R$ 100 = R$ 300, sem confirmar a intenção. O formulário também recebe valor unitário, sem indicar explicitamente total da compra e critério de centavos antes da gravação. |
| Alta | Não há modelo de fatura, fechamento ou vencimento | A conta `credit` tem nome, tipo, saldo inicial e cor; compras usam data e parcelas mensais na mesma data-base. Não há ciclo de cobrança por cartão, itens associados à fatura, estado de pagamento nem baixas vinculadas. |
| Alta | Caixa e dívida são exibidos juntos | Simulação: banco R$ 1.000 e compra parcelada de R$ 300 produzem banco R$ 1.000, cartão -R$ 300 e saldo total R$ 700. Isso é compatível com um saldo líquido dos registros (inclui futuros), mas não representa dinheiro disponível. A projeção deriva movimentos de compras/parcelas, não vencimentos de faturas ou pagamentos previstos; no exemplo o banco permanece R$ 1.000 na projeção sem pagamento manual. |
| Alta | Limite não é gerenciado | Não há limite contratado, comprometido, disponível, ajustes/liberações por pagamento ou estorno; limites existentes são orçamento por categoria, não limites de cartão. |
| Média/alta | Alterações em compras parceladas afetam todo o grupo | Edição/exclusão em grupo está documentada e testada, mas sem separação de parcelas futuras, faturas fechadas ou pagamentos já conciliados. Não alterar histórico fechado automaticamente. |
| Média | Falta gestão específica de cartão | Não há área dedicada, histórico de faturas, pagamentos parciais, estornos, taxas, antecipações, lembretes de fechamento/vencimento nem conciliação do saldo de cartão com o emissor. Fechamento diário atual é genérico por conta. |
| Alta | Validação e sincronização específicas ainda inexistentes | Testes existentes cobrem parcelamento genérico, transferências, falha de gravação e sincronização, mas não validam ciclos de faturas, baixas, encargos e conflitos entre dispositivos nesse domínio. |

#### P11.1 — Correção prioritária do Assessor e segurança de lançamentos (1.8.2 — proposta)

Implementada e integrada na versão 1.8.2 (PR #33, CI #41 e deploy #34 verdes); 113/113 testes locais aprovados (85 núcleo, 28 interface). O schema v4 e o motor Drive não foram alterados.
- [x] Identificar conta/cartão por nome ou pedir confirmação quando ambíguo, nunca escolher silenciosamente outra conta. Oferecer confirmação explícita de valor total × valor da parcela e data.
- [x] Diferenciar pagamento de fatura de despesa e propor transferência da conta pagadora para o cartão, com vínculo à fatura quando disponível; nunca duplicar a despesa das compras. Validar o saldo, a conta de origem e o cartão de destino antes de confirmar.
- [x] Evitar repetir a baixa em caso de retry/duplo toque e não confirmar lançamento se a gravação falhar. Preservar histórico, sinalizar lançamentos potencialmente duplicados para revisão humana; não reclassificar/apagar automaticamente registros anteriores.
- [x] **Incluído na versão 1.8.2 por solicitação do proprietário (18/12/2026): pagamentos parciais e antecipados de cartão.** Permitir registrar quantos pagamentos forem necessários, inclusive antes do fechamento e/ou vencimento, com valor, data, conta pagadora e cartão identificados e confirmação explícita. Cada pagamento deve ser uma transferência distinta do banco para o cartão, reduzindo caixa e obrigação pelo valor efetivamente pago, sem gerar nova despesa, sem exigir quitação integral e sem autorizar pagamentos bancários reais.
- [x] Diferenciar repetição acidental/retry (mesma operação) de dois pagamentos legítimos no mesmo dia e mesmo valor; não bloquear pagamentos legítimos com confirmação explícita. Registrar IDs estáveis, preservar os movimentos existentes e oferecer cancelamento/desfazer consistente. Em 1.8.2, sem motor de faturas, não presumir qual fatura recebeu a baixa nem atribuir estado "paga"; a atribuição, saldo por fatura, crédito excedente e conciliação ficam em P11.3/P11.5. Não inventar o limite liberado nem alterar compras antigas.
- [x] Teste de regressão de aceite: compra fictícia de R$ 1.000 e três pagamentos antes do vencimento, R$ 300 + R$ 200 + R$ 500, devem reduzir o saldo devedor registrado de R$ 1.000 para R$ 700, R$ 500 e R$ 0 (considerando somente essa compra); reduzir a conta bancária pelos valores pagos, manter a despesa da compra em R$ 1.000 e impedir repetição involuntária do mesmo pagamento. Testar também pagamentos em dias distintos ou no mesmo dia/mesmo valor, rejeição de valor inválido, falha de gravação e cancelamento.


Evidências: confirmação de conta/cartão, valor total ou unitário e data; divisão de centavos exata; transferência de pagamento parcial/antecipado com escolha de origem/destino e alerta de saldo registrado insuficiente/crédito; confirmação extra de pagamentos semelhantes; ID estável por operação, retry e cancelamento protegidos; falha de gravação revertida; candidatos históricos de pagamento como despesa sinalizados, sem correção automática. Ação manual Pagar cartão e transferência atual banco→cartão usam a revisão. As datas das parcelas ainda são estimativas mensais, não ciclos de fatura. Sem consulta bancária, validação de fatura real, pagamento bancário, liberação de limite ou conciliação por vencimento; P11.2–P11.6 continuam pendentes. Teste físico Safari/PWA e concorrência entre dispositivos distintos pendentes.

#### P11.2 — Cadastro e limites de cartões

Planejamento detalhado: ver **Ciclo 7 — Planejamento técnico de cartões, limites e faturas (VIDA+ 1.9.0)**. Implementação pendente de autorização.
- [ ] Área Finanças → Cartões; cadastrar vários cartões e editar nome, emissor, cor/bandeira opcional, limite contratado, dia de fechamento e vencimento, saldo/dívida inicial; somente apelido e últimos quatro dígitos opcionais, sem número completo, CVV, senha ou credenciais.
- [ ] Mostrar limite total, utilizado/comprometido, disponível e compras futuras; explicitar regras de comprometimento e liberação (incluindo parcelamento, pagamentos e estornos), admitir ajustes manuais com histórico sem prometer refletir o saldo bancário em tempo real.
- [ ] Arquivar cartão sem destruir compras, faturas ou pagamentos; impedir exclusão que quebre vínculos.

#### P11.3 — Motor de faturas

Planejamento detalhado: ver Ciclo 7 (C7.4–C7.9). Implementação pendente de autorização.
- [ ] Definir ciclo por cartão e datas de compra, competência, fechamento e vencimento separadas; tratar compra no dia de corte, virada de mês/ano, fevereiro/bissexto e dias 29–31. Permitir ajuste manual à regra do emissor, sem pressupor calendário bancário universal.
- [ ] Faturas atuais, futuras e históricas identificáveis, com status aberta/fechada/paga/parcial/atrasada; itens, total, ajustes e saldo a pagar auditáveis. Não mover itens de uma fatura paga/fechada sem revisão explícita.
- [ ] Exibir valor esperado e informado pelo usuário para conciliar a fatura, sem depender de CSV/OFX ou integração bancária.

#### P11.4 — Compras, parcelamentos e ajustes
- [ ] Compra à vista no crédito e parcelada, opção informar total ou parcela, prévia de quantidade e total, distribuição exata de centavos (R$ 100 em 3 parcelas = R$ 100, não R$ 300). Definir primeira fatura a partir do ciclo do cartão.
- [ ] Listar parcelas pagas, na fatura e futuras; revisar edição/exclusão total/parcial mediante confirmação e proteção do histórico conciliado.
- [ ] Estornos parciais/totais, cancelamentos e encargos/tarifas manuais com vínculo e trilha; antecipação de parcelas e parcelamento da própria fatura somente após definição e testes, sem confundir com compra parcelada.

#### P11.5 — Pagamentos e indicadores financeiros
- [ ] Evoluir os pagamentos parciais/antecipados de P11.1 para conciliação por fatura: pagamento integral/parcial, múltiplas baixas, saldo devedor por ciclo e crédito excedente com vínculo estável e idempotência; saída do banco e baixa da dívida sem duplicação de despesa, pagamentos desfeitos de forma consistente, encargos separados.
- [ ] Separar dinheiro disponível em bancos/carteira, dívida dos cartões, saldo líquido (com ou sem compromissos futuros, identificado) e limite disponível. Definir competência das compras e fluxo de caixa no vencimento/pagamento; projeção 30/90 dias sem contar compra e pagamento duas vezes.
- [ ] Painel de todos os cartões, próxima fatura, total devido, datas de fechamento/vencimento, parcelas e comprometimento. Lembretes locais opcionais, sem gerar pagamentos automáticos. Integrar ao início personalizável e ao futuro P10 sem alterar funcionalidades existentes.

#### P11.6 — Migração, privacidade, sincronização e aceitação
- [ ] Planejar modelo e estratégia de migração antes de alterar schema: preservar IDs, compras antigas, parcelas, transferências, saldos e alterações de contas/categorias; fazer backup, validar versões compatíveis e interromper migração em falhas. Se necessário novo schema, aprovar explicitamente antes de implementá-lo.
- [ ] Reutilizar Drive privado, mecanismo de mesclagem, exclusões e recuperação seletiva somente após testes de integridade; não sincronizar informações sensíveis desnecessárias. Testar primeira sincronização, pagamentos concorrentes e edição de fatura entre aparelhos, offline e retry com identificadores estáveis.
- [ ] Testes unitários e de interface: vários cartões, compra antes/no/depois do fechamento, datas-limite, 100/3 exato, duas baixas parciais, pagamento integral, estorno, duplicação pelo Assessor, limite, projeção, falhas de persistência, migração e restauração. Testar Safari/iPhone, tablet e PC reais quando disponíveis.
- [ ] Dividir em PRs isolados: correção P11.1 → cadastro/modelo/migração P11.2–P11.3 → compras/pagamentos/indicadores P11.4–P11.5 → validação P11.6. Cada etapa depende de autorização, CI verde e revisão do proprietário; nenhuma mudança automática em dados reais.

Critério de aceite: compra no crédito aumenta a obrigação e reduz o limite conforme regra definida, mas não baixa o caixa antes do pagamento; pagamento reduz banco e dívida exatamente uma vez; saldo total das parcelas corresponde ao valor confirmado; fatura é reconciliável por ciclo e cartão, indicadores distinguem caixa e dívida, histórico e sincronização permanecem íntegros. P6 CSV/OFX permanece adiada. P11 tem precedência sobre a implementação visual P10; protótipos P10 sem impacto nos dados podem ser avaliados em paralelo.

### Prioridade 12 — Produtividade e usabilidade V4 (publicada na 1.9.6)

Autorizada pelo proprietário em 20/12/2026 após publicação da Aurora 1.9.4. Sem migração, importação bancária ou mudanças nas regras financeiras.
- [x] Acesso direto a despesa, receita e transferência na lista de transações, reutilizando os formulários e confirmação existentes.
- [x] Filtro por conta, tipo e pesquisa de palavras independentes; transferências localizáveis nas duas contas e limpeza dos filtros em uma ação.
- [x] Busca global refinada por área e palavras fora de ordem.
- [x] Exibição progressiva de transações em lotes de 60; totais abrangem todos os resultados, exportação CSV permanece integral. Validação DOM com 125 lançamentos.
- [x] Estilos para controles estreitos, nomes acessíveis, estado dos filtros e versão/cache consistentes.
- [x] CI #88 e deploy Pages #55 concluídos; PR #54 integrado, 370/370 verificações, versão 1.9.6 publicada em 21/12/2026. O proprietário confirmou a recuperação/abertura no iPhone em 21/12/2026; isso não equivale a concluir todas as verificações físicas anteriores. V4 preservado; V5 desativada.

### Prioridade 13 — Inteligência financeira (V4)

Planejamento autorizado pelo proprietário em 21/12/2026, após confirmação da recuperação do PWA 1.9.6 no iPhone. A marca oficial nas versões futuras passa a ser apenas **VIDA+**, sem subtítulo Aurora. Preservar a identidade visual existente, histórico e identificadores internos. O candidato 1.9.7 implementa as seis etapas em Finanças → Inteligência, com atalho no Início e consultas do Assessor; [métodos e critérios](docs/INTELIGENCIA-FINANCEIRA-V4.md). CI e autorização de publicação são gates independentes.

| Etapa | Entrega | Critério de aceite |
| --- | --- | --- |
| P13.1 — Evolução patrimonial | Painel de saldos líquidos registrados por período, evolução mensal, receitas, despesas e variação; indicar data da última atualização e diferença entre caixa e dívida registrada de cartões. | Usar as regras atuais V4 de saldo, transferência, datas e valores em centavos; não duplicar compra/pagamento de cartão, não apresentar limite de cartão como patrimônio, não inventar saldo ou valor de mercado. |
| P13.2 — Gastos recorrentes | Detectar padrões por descrição normalizada, categoria, valor e intervalo; permitir revisar e identificar a origem dos dados. | Separar recorrências cadastradas de padrões inferidos; explicitar critérios e incerteza; nenhuma criação, correção, exclusão ou classificação automática. |
| P13.3 — Alertas financeiros | Orçamentos próximos do limite, variação anormal, pressão de caixa e vencimentos futuros registrados. | Comparar períodos compatíveis, sinalizar base insuficiente e respeitar a projeção V4; alertas informativos, sem executar pagamentos nem alterar registros. |
| P13.4 — Comparação de despesas | Gráficos por categoria, períodos atual/anterior, totais e diferença em reais e percentual; acesso aos lançamentos correspondentes. | Transferências não são despesas; lidar com período anterior zero, estornos, meses parciais e filtros; totais devem reconciliar com o extrato. |
| P13.5 — Relatórios interativos | Painel responsivo, filtros por conta, período e categoria, navegação aos registros e exportação consistente. | Mesmo conjunto de filtros para gráficos, totais e detalhamento; exportação integral; funcionamento offline, acessibilidade e formato adequado ao iPhone. |
| P13.6 — Assessor financeiro | Respostas e recomendações baseadas nos indicadores, com período e explicação de origem; controlar alertas exibidos. | Somente dados registrados no dispositivo; regras transparentes; sem aconselhamento transacional, promessas ou números inventados; nenhuma transmissão externa ou gravação automática. |

**Execução:** P13.1 e P13.4 concluídas em código — base única de indicadores de leitura; P13.2/P13.3, P13.5 e P13.6 também implementadas. Nova aba, filtros de mês/conta/categoria, exportação integral e controles locais de visualização de alertas. Nenhuma escrita de registros financeiros pelo painel e nenhuma configuração persistente nova. Reutilizar cálculos e modelos V4 existentes. Não criar servidor, novas coleções persistentes, motor independente, credenciais, integração bancária ou V5. Dados e sincronização existentes não serão modificados.

**Gate de distribuição:** testes com dados fictícios, regressões de saldo/transferência/cartões/parcelamentos/estornos e períodos, UI móvel/offline, sem perda ou duplicação de dados; CI verde e revisão do proprietário antes da publicação. P6 CSV/OFX permanece adiada; P11 avançada permanece condicionada aos gates V5 independentes. CI #90 aprovado (390/390: 16 inteligência, 12 PWA, 93 núcleo, 42 interface, 222 módulos, 5 preflight). Proprietário autorizou publicação V4 da 1.9.7 em 21/12/2026; distribuição condicionada à nova execução verde e deploy. Verificações físicas em iPhone/PC desta versão permanecem pendentes.

**Publicação confirmada:** PR #55 mesclado em 21/12/2026, CI #91 e GitHub Pages #56 verdes; 390/390 verificações após merge. Schema V4, migração V5 desativada; validações físicas pendentes.

### Prioridade 14 — Revisão financeira (proposta implementada na candidata 1.9.8)

Evolução direta da P13: converter diagnósticos e alertas de qualidade em uma central de revisão. Identificar registros afetados por valores, datas, contas, categorias, tipos e identificadores inválidos/repetidos; apresentar separadamente candidatos a pagamentos de fatura legados, sem tratá-los como duplicidade comprovada. Filtros, paginação e acesso à edição manual apenas quando o identificador é inequívoco. Nenhuma correção automática, persistência adicional ou mudança de schema; P6 e P11 permanecem condicionadas. CI #92 verde (392/392). Publicação 1.9.8 V4 autorizada pelo proprietário em 21/12/2026, condicionada à revalidação e deploy. Verificações físicas pendentes.

### Prioridade 15 — Refinamento do vidro (candidata 1.9.9)

Solicitação do proprietário em 21/12/2026: efeito de vidro mais transparente no sistema. Reduzir opacidade de cartões, listas e barras, acentuar fundo e bordas luminosas, manter texto e controles opacos e preservar alertas, formulários, hierarquia e navegação. Desfoque limitado às barras para evitar amplificação de custo de renderização no iPhone. Fallback opaco, modo claro/escuro, contraste e preferência de reduzir transparência; nenhuma alteração de dados, schema V4 e V5 desativada. CI #94 verde (394/394); publicação autorizada em 21/12/2026, condicionada à revalidação e deploy. Verificações físicas pendentes.

**Publicação 1.9.9 confirmada:** PR #57 integrado, CI #95 e deploy Pages #58 concluídos; 394/394 verificações. V4 ativo, V5 desativada; validações físicas pendentes.

### Prioridade 16 — Workspace PC (candidata 1.10.0)

Solicitação do proprietário em 21/12/2026: aprimorar a apresentação em computadores. Cabeçalho disponível em notebooks com mouse/trackpad a partir de 1024 px, menu lateral dimensionado pela largura, leitura em duas colunas equilibradas, extrato cronológico amplo com metadados lado a lado a partir de 1280 px, filtros visíveis, agenda adaptada a telas baixas, tarefas com áreas de acionamento maiores, inteligência e revisão financeira adaptadas e Assessor com vidro. Manter ordem DOM, atalhos existentes e acesso à sincronização; alterações exclusivamente visuais em PC (viewport e ponteiro fino), sem nova persistência nem alteração de dados ou V5. CI #96 verde (396/396); publicação V4 autorizada em 21/12/2026, condicionada à revalidação e deploy. Verificações físicas pendentes.

**Publicação 1.10.0 confirmada:** PR #58 integrado, CI #97 e deploy Pages #59 concluídos (396/396 verificações). V4 ativo e V5 desativada; validação física pendente.

### Prioridade 17 — Busca global e produtividade (candidata 1.10.1)

Evolução do workspace PC: atalhos Ctrl/Cmd+K preservam campos de texto, rascunhos e diálogos; setas, Enter e Esc permitem navegação; resultados em lotes de 50, filtros preservados e sem limite fixo de 50 resultados. Identificadores repetidos em qualquer coleção bloqueiam abertura ambígua. Busca somente local e leitura dos dados; nenhuma nova persistência, alteração de schema ou V5. CI #98 verde (398/398); publicação V4 autorizada em 21/12/2026, condicionada à revalidação e deploy. Verificações físicas pendentes.

**Publicação 1.10.1 confirmada:** PR #59 integrado, CI #99 e deploy Pages #60 concluídos (398/398 verificações). V4 ativo e V5 desativada; validação física pendente.

### Prioridade 18 — Extrato personalizado (candidata 1.10.2)

Intervalo de datas explicitamente aplicado e validado, categoria combinável com os filtros atuais, retorno ao mês, totais da seleção completa (transferências neutras e valores inválidos sinalizados), CSV filtrado com proteção de fórmulas e exportação integral anterior preservada. Não criar novas estruturas de persistência nem alterar schema, pagamentos ou sincronização. V4 ativo, V5 desativada; CI #100 verde (400/400); publicação V4 1.10.2 autorizada em 21/12/2026, condicionada à revalidação e deploy; verificações físicas pendentes.

**1.10.2:** PR #60 integrado, CI #101 verde (400/400), deploy Pages #61 concluído (400/400 verificações); verificações físicas pendentes.

### Prioridade 19 — Vidro mais leve (candidata 1.10.3)

Refinar a transparência solicitada pelo proprietário: cartões 30% claros e 34% escuros; barras 84% com contraste mínimo 4,5:1 nos cenários testados; iluminação ampla em PC com ponteiro fino, sem novos desfoques nos cartões; folhas, campos, avisos críticos e ações mantêm superfícies existentes. Respeitar contraste forçado e redução de transparência. Sem alteração funcional, de dados, schema ou V5. CI #102 verde (401/401); autorização específica em 21/12/2026, publicar somente após novo CI verde.

**Publicação 1.10.3 confirmada:** PR #61 integrado, CI #103 e deploy Pages #62 concluídos (401/401 verificações). Validação física pendente.

### Prioridade 23 — Extrato com saldos e conciliação (1.10.9 publicada)

Aprovada pelo proprietário em 22/12/2026. Primeiro ciclo das 24 melhorias propostas. Schema V4, sem migração V5, preservação integral do histórico e validação antes de publicar.

- [x] P23.1 Saldo diário no extrato: conta filtrada ou saldo consolidado com detalhamento por conta, distinguindo cartões e contas sem cartão.
- [x] P23.2 Saldo após cada movimentação: ordem por data, criação e ID; não presumir horário bancário.
- [x] P23.3 Saldo inicial e final do período: calcular com histórico integral, independentemente da filtragem ou paginação.
- [x] P23.4 Conferência bancária pelo extrato: informar saldo real por conta e data e mostrar diferença, sem lançar ajuste; reutiliza accountClosings V4 e preserva demais conferências.
- [x] P23.5 Indicador dos dias não conferidos, parcialmente conferidos, conferidos ou divergentes; datas futuras não são conferências.
- [x] P23.6 Dias sem movimentação: opção de exibição paginada, incluindo saldo carregado dos dias anteriores.
- [x] P23.7 Candidata 1.10.14: opção local para mostrar ou ocultar o painel de saldo diário nas transações; preserva demais saldos, filtros, registros e cálculos. Padrão visível.
- Critérios de aceite: transferências internas, datas futuras, conta/cartão, busca/categoria, filtros, paginação, dias vazios, saldo negativo, ordem intradiária determinística, conferência parcial e falha de gravação. Nenhum saldo real é inferido.
- Status: publicada pelo PR #68 em 22/12/2026, CI e deploy aprovados; validação física pendente.

### Prioridade 24 — Produtividade no lançamento (1.10.10 e candidata parcial 1.10.11)

- [x] P24.1 Duplicar despesas e receitas simples de contas não crédito, sempre como novo registro revisável com data de hoje; transferências, parcelas, cartões e recorrências ficam fora deste primeiro escopo.
- [x] P24.2 Candidata 1.10.14: edição em massa de categoria, conta e data, prévia de mudanças e confirmação atômica. Até 100 lançamentos simples filtrados por operação; transferências, cartões, parcelas, recorrências e registros inválidos protegidos; valores e descrições preservados.
- [x] P24.3 Modelos favoritos fixados no dispositivo, com até seis atalhos no menu Adicionar; sem gravação automática.
- [ ] P24.4 Rascunhos automáticos locais, descartáveis e recuperáveis sem gravar movimentações.
- [x] P24.5 Filtros favoritos do extrato: persistência local, tipo, busca, conta, categoria, período e dias vazios; uso revisável sem alterar os registros. Candidata 1.10.11.
- [x] P24.6 Candidata 1.10.15: reclassificação inteligente do histórico, apenas mediante revisão explícita. Mesma descrição normalizada, conta e tipo, pelo menos três datas anteriores distintas em 180 dias e categoria unânime; somente transações simples, seleção individual e gravação atômica.

### Prioridade 25 — Controle financeiro e compromissos (planejada)

- [x] P25.1 Candidata 1.10.17: estorno/reembolso integral ou parcial vinculado à despesa simples efetiva em conta sem cartão; uma devolução por despesa, ID determinístico, crédito na mesma conta, limite do valor original, edição/exclusão controladas e diagnóstico de vínculo inconsistente. Múltiplas devoluções e cartões/parcelas/recorrências ficam para ciclo posterior.
- [x] P25.2 Candidata 1.10.16: painel de parcelas futuras registradas em Projeção, totais por mês/conta, despesas e receitas separadas, cartão distinguido das demais contas; sem inferir parcelas, vencimentos ou pagamentos.
- [ ] P25.3 Contas avulsas a pagar e receber, separadas de lançamentos efetivos.
- [ ] P25.4 Central de cobranças em atraso, pendências e baixas parciais.
- [x] P25.5 Candidata 1.10.15: primeira data de caixa negativo previsto dentro de 30 dias, distinta da data do saldo mínimo; agregação líquida por dia, sem cartão/investimento e sem inferir saldo bancário.
- [ ] P25.6 Disponibilidade por instituição, reservas e dívidas separadas.

### Prioridade 26 — Relatórios e experiência (planejada)

- [ ] P26.1 Relatório de evolução patrimonial registrada.
- [x] P26.2 Candidata 1.10.16: comparador de períodos personalizados inclusivos de 1 a 366 dias, duração equivalente, sem sobreposição, filtros de conta/categoria e transferências neutras.
- [x] P26.3 Candidata 1.10.15: gastos registrados por dia da semana, dentro dos filtros da inteligência.
- [x] P26.4 Candidata 1.10.15: dez maiores grupos de despesas por descrição normalizada, sem inferir identidade bancária; total de descrições genéricas/ausentes separado.
- [ ] P26.5 Painel inicial com indicadores financeiros personalizáveis dentro dos cartões existentes.
- [ ] P26.6 Atalhos de teclado no PC, preservando edição e acessibilidade.

As 24 propostas acima estão aprovadas para inclusão no roadmap. Implementação em ciclos de prioridade; P24.4 e demais itens de P25 e P26 continuam planejados. Qualquer alteração incompatível com V4 será planejada separadamente, sem ativação de V5.

### Prioridade 27 — Organização financeira e fechamento seletivo (solicitação 22/12/2026)

- [x] P27.1 Fechamento diário seletivo: preencher somente as contas desejadas, aceitar zero e saldos negativos explícitos, preservar registros anteriores se o campo estiver vazio, informar quantidade de contas registradas e permitir completar depois. Não criar ajustes ou lançamentos. Candidata 1.10.11, publicação condicionada ao CI e aprovação.
- [x] P27.2 Candidata 1.10.13: Preferências por conta: definir quais contas são normalmente conferidas e frequência de conferência (diária, semanal, mensal ou manual), sem excluir contas, mudar saldo, fabricar fechamento nem omitir pendências sem explicação. Preferências locais por dispositivo, dia da semana e do mês configuráveis; contas novas diárias, manual fora da programação.
- [x] P27.3 Candidata 1.10.12: organizar todas as seções financeiras por frequência de uso e finalidade: Resumo, Transações, Recorrências e Fechamentos em acesso direto; Planejamento (Orçamentos, Metas e Projeção), Análise (Inteligência e Revisão) em navegação compacta. Preservar atalhos, relatórios, configurações, acessibilidade por teclado e caminhos no iPhone. Nenhuma funcionalidade removida.
- [x] P27.4 Candidata 1.10.13: Filtros do fechamento: pendentes, registradas, divergentes e todas; histórico por conta/data e conferências parciais claramente diferenciadas de conferência completa. Testar contas novas e removidas, zero, negativo, campos vazios, erros e falha de gravação.
- Critérios: manter schema V4, sincronização, registros e migração V5 desativada. Preferências não podem alterar a contabilidade.

### Prioridade 22 — Gerenciamento de dispositivos (candidata 1.10.6)
- Sessão temporária explícita antes do login; escritor independente, confirmação remota e não contagem entre permanentes; consulta sem alterações já cobertas evita novo arquivo.
- Central: permanentes, temporários, arquivados, nome remoto e última atualização; consolidação selecionada de um aparelho permanente com read-back íntegro antes de alterar apenas metadados.
- Temporários inativos há 24 horas: consolidação automática por aparelho permanente. Fontes arquivadas permanecem na leitura e podem reativar com novas gravações; não apagar arquivos ou dados nem compartilhar identificadores de escrita. Testar concorrência, exclusões, falhas, recuperação e V4. OAuth real/iPhone físico pendentes; publicação somente após CI e autorização específica.

### Prioridade 21 — Auditoria visual (candidata 1.10.5)
- Revisão da interface observada em produção: gráficos, metas, extrato, fechamento, projeção, inteligência, início e formulários.
- Regredientes de geometria com dados fictícios nas 5 áreas, 8 abas de finanças, claro/escuro em desktop e mobile. Validar evidências do CI; iPhone físico pendente.
- Schema V4, dados, sincronização e bloqueio de ativação V5 preservados. Não publicar sem autorização e evidências.

### Prioridade 20 — Densidade adaptativa no PC (candidata 1.10.4)

Corrigir lacunas observadas nas capturas de início e resumo financeiro: largura integral por padrão, pareamento somente de vizinhos compactos no início ou gráficos preenchidos no resumo; preservar a ordem e visibilidade personalizadas dos cartões. Estados vazios horizontais, indicadores fluidos, gráficos com altura proporcional limitada e identificação de meses com zero movimentações, listas de recorrências e lançamentos que se expandem conforme a largura disponível. Escopo exclusivo de PC para alterações de layout, sem ocultar controles ou comprometer toque. V4 ativo e V5 desativada; sem alteração de persistência ou sincronização. CI #104 verde (403/403); autorização explícita em 21/12/2026, publicar somente após novo CI verde. Verificações físicas pendentes.

## Entregas adicionais já realizadas

- [x] **Busca global (1.5.6):** pesquisar transações, compromissos e tarefas em uma única interface e abrir o item selecionado.

## Ordem recomendada de execução

1. **Fases 1–7:** concluídas conforme o estado documentado. O domínio próprio permanece opcional e não bloqueia o uso atual.
2. **Prioridades 1–4:** concluídas em código e documentação; a Prioridade 1 foi verificada em Chromium remoto com viewports emulados.
3. **Estabilização:** concluir a etapa de estabilização, com evidências, antes de iniciar novas funcionalidades.
4. **Prioridades 5–9:** central de segurança integrada; P6 (importação) adiada; P7–P9 integradas na 1.8.0, CI #36 e deploy #30 verdes; validar fisicamente no iPhone e PC; retomar P6 somente por nova decisão.
5. **Ciclo 4:** auditoria e refinamento integrados na 1.8.1, CI #37 verde; deploy #32 verde após PR documental #30; testes físicos pendentes.
6. **P11:** sanar primeiro os riscos de cartões e faturas (P11.1), depois desenvolver o módulo com plano de migração e testes; dados reais não serão corrigidos automaticamente.
7. **P10:** prototipar e aprovar o visual premium e os três layouts; prototipagem sem impacto nos dados pode ocorrer em paralelo; implementação após estabilização do domínio de cartões e nova autorização.
8. **A cada release:** abrir PR, confirmar CI verde, confirmar o job `deploy` verde e verificar a versão publicada. Se somente a publicação falhar por indisponibilidade ou erro de artefato, avaliar e repetir o job `deploy`; não registrar a release como publicada antes de ele concluir com sucesso.



## Ciclo 4 — Auditoria geral e refinamento (1.8.1)

Autorizado em 18/12/2026. Escopo: revisão e correção de problemas reproduzíveis em código, sem migração de schema, alteração do motor Drive, importação CSV/OFX ou dados reais.

| Etapa | Evidências e estado |
| --- | --- |
| 1. Auditoria geral | Base local conferida com blobs do commit 48f236f; revisão de lógica financeira, persistência, navegação e aparência. Correções de falhas de gravação em lançamentos e fechamentos; sem promessa de auditoria exaustiva de segurança. |
| 2. Integridade | Validação estrita de campos monetários; diagnóstico somente leitura de transações com valores, datas, IDs, tipos e referências problemáticos. Não corrige nem exclui histórico. |
| 3. Cálculos | Conservação de transferências, previsão sem contas inexistentes, comparação de meses completos, limite de orçamento por centavos e ordenação por data/criação. Saldo total mantém semântica de incluir lançamentos futuros; fechamento e projeção usam data de corte. |
| 4. Desempenho | Agregação dos saldos de todas as contas em uma passagem; teste de 40 contas/4.000 lançamentos, sem medir ganho em milissegundos. Indexação das recorrências previstas; sem cache persistente novo. |
| 5. Visual e responsividade | Tratamento de valores longos, grades estreitas, foco visível e aviso de integridade. Inspeção CSS e testes DOM; Chromium local indisponível, renderização visual real pendente. |
| 6. iPhone e usabilidade | Abas de finanças com seleção visível e navegação por teclado, estado aria-current das abas, mensagens de erro de saldo. Validação física Safari/PWA, zoom e OAuth permanece pendente. |
| 7. Documentação | Atualizado estado de release, roadmap, README e changelog. P6 continua adiada. |

Validação local: 98 testes aprovados (75 núcleo, 23 interface com jsdom), incluindo 10 novos testes. O schema v4 e o arquivo de sincronização permanecem inalterados. Dados reais não foram acessados nem modificados. Casos de corrupção histórica permanecem sujeitos à revisão do proprietário a partir de backup; o diagnóstico não substitui uma conciliação bancária. Sem alteração automática de registros.

### Pendências de aceite

- [x] CI #37 aprovado e PR #29 integrado pelo proprietário.
- [ ] Confirmar deploy após merge e versão publicada.
- [ ] Validar layout em navegador real, Safari/iPhone e PWA instalada (campos, foco, rolagem, zoom e leitura).
- [ ] Validar primeira sincronização em navegador novo e recuperação seletiva com backup de teste, sem modificar dados reais por engano.
- [ ] Revisar futuramente a tolerância a falhas de gravação de outros formulários e mecanismos de recorrência concorrente; este ciclo não mudou o protocolo de mesclagem.


## Ciclo 7 — Planejamento técnico de cartões, limites e faturas (VIDA+ 1.9.0)

**Estado: planejamento autorizado em 18/12/2026; implementação NÃO autorizada.** Escopo P11.2 e P11.3. Base verificada: 1.8.2, PR #33 integrado (`85f53e1`), CI #41 aprovado (113 testes: 85 núcleo, 28 interface), deploy #34 concluído. A decisão de migrar para schema v5 é uma proposta técnica a ser aprovada, não uma alteração realizada. P11.4–P11.6 permanecem planejadas, P6 CSV/OFX adiada e P10 visual premium preservada. Nenhuma consulta ou modificação dos dados reais.

### C7.1 — Princípios e limites do escopo

- Manter `accounts` (tipo `credit`) e `transactions` como fonte financeira: compra = despesa associada à conta cartão; pagamento real já registrado = transferência de uma conta não crédito para o cartão, com ID próprio. A fatura será uma visão/agrupamento conciliável, não uma nova despesa, conta bancária ou movimentação.
- Separar compra (data original), competência de cobrança (ciclo), fechamento, vencimento, pagamento (data real) e data do registro. Datas e valores históricos não serão reescritos por cálculos de fatura.
- Cadastro/configuração, visualização de limites estimados, motor de ciclo, associação de compras e **vínculo manual de pagamentos existentes, inclusive parciais e antecipados**, conciliação manual e proteção dos ciclos fechados. P11.4/P11.5 evoluirão o fluxo completo de compras, estornos, parcelamento de fatura, antecipação de parcelas, encargos, pagamento assistido e projeções integradas; não simular automaticamente juros, rotativo ou pagamentos reais na 1.9.0.
- Sem conexão bancária, painel de terceiros, CSV/OFX ou armazenamento de número completo de cartão, CVV, senha, credenciais ou dados sensíveis desnecessários. Cada cartão é cadastrado por apelido; emissor, bandeira, cor e últimos quatro dígitos opcionais.

### C7.2 — Modelo de dados proposto (schema v5, migração explícita)

Os nomes abaixo são especificações de projeto, não código. Todos os valores monetários em centavos inteiros seguros; moeda BRL. Datas civis ISO YYYY-MM-DD, mês de competência YYYY-MM, timestamps de registro em UTC, sem converter a data civil pelo fuso do dispositivo. IDs estáveis e independentes do nome; `_sync`/tombstones mantêm o protocolo atual como ponto de partida.

| Entidade proposta | Identificador e campos essenciais | Regras de integridade |
| --- | --- | --- |
| `accounts` (existente) | ID original, nome, tipo credit, initial, cor | Única conta contábil por cartão; manter IDs, saldo inicial, nomes, cores e metadados. Não criar nova conta para converter uma existente nem excluir contas vinculadas. |
| `cardProfiles` (nova coleção) | ID determinístico `card:<accountId>`, accountId, emissor/apelido complementar, bandeira/últimos 4 opcionais, status active/archived, baselineDate opcional | Um perfil por conta credit. Não duplicar saldo ou limite em accounts. Arquivar sem apagar registros; excluir só perfil sem referências e mediante confirmação. |
| `cardTerms` (histórico de regras) | ID estável da revisão, cardId, effectiveCycle YYYY-MM, creditLimit (null = desconhecido), closeDay 1–31, dueDay 1–31, dueMonthOffset 0/1, cutDayRule (include/exclude), createdAt | Revisões válidas a partir de competência futura, sem alterar ciclos anteriores; nunca registrar duas revisões efetivas concorrentes sem revisão explícita. Limite zero é diferente de não informado. |
| `cardInvoices` (nova coleção) | ID determinístico `invoice:<cardId>:<closingYYYY-MM>`, cardId, competência, início/fim do ciclo, fechamento/vencimento efetivos, referência à revisão, estado estrutural open/closed, closedAt opcional, total informado/conciliado em centavos opcional, revisão do fechamento | Uma fatura por cartão/competência. Snapshot de fechamento é evidência para auditoria, não uma despesa; totais recalculados dos itens para detectar divergência. Fatura não é movida por alteração retroativa de regras. |
| `cardInvoiceItems` (vínculos) | ID determinístico por transactionId, invoiceId, transactionId, purchaseDate confirmada opcional, competence, installmentGroup/index se existentes | Um lançamento pode pertencer a no máximo uma fatura. Valor vem de transactions; fotografia do valor no fechamento é somente para auditoria. Não inventar purchaseDate em registros antigos. Transferência jamais vira item de compra. |
| `cardPaymentAllocations` (vínculos) | ID determinístico por transferId+invoiceId, transferId, invoiceId, amount, createdAt | Transferência do banco para o mesmo cartão já existente; soma das alocações <= valor transferido; nenhuma nova movimentação. Suporta vários pagamentos/fatura, divisão manual de uma transferência entre faturas e crédito não alocado. Alocação de cartão diferente ou transferência excluída entra em conflito. |
| `cardOpeningAssignments` (conciliação do saldo legado) | ID estável por cartão+fatura, cardId, invoiceId, amount, referência ao saldo inicial confirmado e data-base, status | Distribuir opcionalmente parte da obrigação inicial já registrada em accounts.initial, sem criar despesas ou alterar initial; total associado não excede dívida inicial comprovada, não contar compras que já constem como itens. Se data-base ou origem for incerta, manter não conciliado. |
| `cardLimitAdjustments` (ajustes de estimativa) | ID estável, cardId, data, signedDelta, motivo, createdAt | Ajuste explicitamente de limite, não receita/despesa/transferência; não simular mudança na dívida. Manter trilha e reversão com registro, sem sobrescrever o histórico. |

Campos calculados (total de fatura, pago, restante, limite usado/disponível, estado de pagamento) não serão persistidos como fonte autoritativa; caches opcionais são reconstruíveis. Registros fechados mantêm uma fotografia/revisão para detectar alteração, com divergência explícita. É proibido duplicar uma mesma compra nos itens e no saldo inicial. Se o modelo final requerer ajustes aos campos propostos, registrar justificativa e obter aprovação antes da implementação.

### C7.3 — Cadastro e comportamento do limite (P11.2)

1. Finanças → Cartões: listar cartões ativos/arquivados, cadastro de novo cartão, ativação de conta credit existente sem mudar ID, configuração de limite, fechamento, vencimento e regra do dia de corte. Campo de dívida inicial apenas no cadastro novo (valor negativo na conta, após confirmação). Para contas antigas, mostrar saldo inicial existente e permitir conciliação mediante revisão humana, sem alterar automaticamente.
2. Mostrar por cartão: limite contratado, saldo financeiro do cartão, compromisso total incluindo parcelas futuras, usado estimado, disponível estimado, eventuais valores pendentes de conciliação e última revisão. Se limite não informado, exibir “Não informado”, não assumir zero.
3. Regra de estimativa padrão a aprovar: somar a obrigação dos lançamentos existentes do cartão (compras/parcelas assinadas, saldo inicial e transferências de pagamento, sem contar vínculos de fatura como dinheiro) usando `accountBalance()` compatível com o saldo líquido atual. Usado estimado = max(0, -saldo do cartão + soma de ajustes de limite vigentes). Disponível estimado = limite contratado - utilizado; se negativo, mostrar excesso e não mascarar. Crédito de pagamento excedente não aumenta automaticamente o limite acima do contratado. Limite não é conta bancária; não entra em totalBalance. Pagamento registrado reduz a obrigação, mas a liberação pelo emissor pode não ser imediata; informar estimativa, ajustes manuais auditáveis e divergência com valor informado pelo usuário, sem afirmar sincronização com banco.
4. Exemplo verificável: limite R$ 5.000, compra de R$ 1.200 em 3x, sem outras operações, implica R$ 1.200 comprometidos e R$ 3.800 disponíveis na estimativa. Pagamento de R$ 300 reduz saldo devedor para R$ 900 e disponível estimado passa a R$ 4.100. Não criar receita de R$ 300. Outras regras de liberação são explicitamente configuráveis/ajustáveis, sem ocultar que é uma estimativa.
5. Alterar dia de fechamento/vencimento ou limite requer data de vigência e prévia. Regras de ciclo passam a valer a partir do próximo ciclo não fechado, nunca retroativamente por padrão; alteração de limite pode valer na data/competência explicitamente escolhida, preservando versões anteriores. Arquivar cartão bloqueia novos gastos por padrão, mas permite visualizar histórico, pagamentos e conciliação de dívida remanescente.


**Etapa 7B — proposta em homologação:** serviço V5 isolado de cadastro, limites, revisões, arquivo, ajustes/reversão e prévia/confirmação; interface responsiva sintética fora do deploy, sem ativar a migração. 147 testes locais aprovados (132 regressões + 15 específicos). Ver [docs/CICLO-7B.md](docs/CICLO-7B.md). Integração às rotas operacionais e testes físicos/OAuth continuam nos gates 7C/7D.

### C7.4 — Algoritmo determinístico de ciclos e faturas (P11.3)

- A competência canônica é o mês de fechamento, não o mês de vencimento. Para cada competência C, fechamento = dia configurado limitado ao último dia de C; vencimento = dia configurado no mês C + dueMonthOffset (0 = mesmo mês, 1 = próximo), limitado ao último dia desse mês. Validar vencimento estritamente após fechamento, inclusive depois de ajustar dias em fevereiro; combinação inválida pede revisão e não gera ciclo. Exibir as datas calculadas antes de salvar. Ajustes de fim de semana/feriado ou regras especiais dependem de informação manual do emissor; não presumir calendário universal.
- Regra include: compras no dia do fechamento pertencem ao ciclo que fecha naquele dia; próximo ciclo começa no dia seguinte. Regra exclude: compras no dia de fechamento vão para a próxima competência; o intervalo termina no dia anterior ao fechamento. Encadear fronteiras consecutivas sem sobreposição/lacuna; quando a regra mudar, calcular e persistir explicitamente a transição, impedir abertura de ciclo conflitante sem revisão.
- Exemplos (datas fictícias): fechamento dia 25, vencimento dia 5 do mês seguinte, include: compras em 24/12 e 25/12 entram no ciclo 2026-12, vence 05/01/2027; compra 26/12 entra em 2027-01, vence 05/02. Com exclude, compra 25/12 pertence ao ciclo 2027-01. Fechamento dia 31 em fevereiro vira dia 28/29 conforme ano.
- Compras novas após configuração: sugerir atribuição pelo ciclo de compra; para parcelamento com data de compra conhecida e grupo íntegro, sugerir primeira fatura pelo ciclo e parcelas seguintes nas competências mensais consecutivas, preservando os IDs e valores exatos já registrados; liberar novas associações apenas com validação/confirmacão do usuário. Sem data original confiável ou grupo completo, não inferir silenciosamente. Parcelas anteriores à primeira configuração aparecem com sugestões não vinculadas, revisáveis.
- Gerar fatura sob demanda (competência atual e janela visual futura) por ID determinístico; repetir geração ou sincronizar duas cópias não cria outra fatura do mesmo cartão/ciclo. Consultar/criar separadamente; visualizar meses não cria automaticamente lançamentos, despesas ou pagamentos. Atraso é derivado da data civil atual + saldo restante, não gera juros.
- Fatura aberta: itens revisáveis, inserção/alteração mediante validação. Fechar: apresentar itens, totais e diferenças, confirmar manualmente, gravar fotografia e versão do conjunto. Depois de fechada, impedir mover, alterar ou excluir itens vinculados por fluxo genérico, inclusive edição/remoção de parcelas, Assessor, undo, recuperação seletiva e importação; oferecer revisão explícita/reabertura auditada somente se política aprovada permitir e proteger pagamentos conciliados. Não esconder divergências por alterações vindas de aparelho antigo; exigir resolução humana. Ajustes contábeis/estornos completos dependem de P11.4.
- Estado estrutural (futura/aberta/fechada) separado do financeiro (não paga/parcial/quitada/atrasada). Uma aberta antecipadamente paga não vira “fechada”: futuras compras podem aumentar o saldo. Encerrada e saldo <= 0 = quitada; vencida e saldo > 0 = atrasada (inclusive se parcial). Não confundir fechamento de fatura com fechamento diário de banco.
- Fórmulas: total a cobrar = soma de valores dos itens confirmados + saldo inicial previamente associado uma única vez (e ajustes reais vinculados somente quando P11.4 os suportar). Pago = soma das alocações válidas de transferências existentes. Restante = max(0, total - pago); crédito excedente fica não alocado no cartão, visível para revisão, não se cria despesa, receita, pagamento fictício ou quitação automática de outra fatura. Conciliar valor informado da fatura do emissor com total calculado, mostrar diferença e manter os dois valores; nunca equilibrar artificialmente criando lançamento.

### C7.5 — Uso de pagamentos parciais/antecipados já suportados pela 1.8.2

- Usuário pode registrar R$ 300 + R$ 200 + R$ 500 antes do vencimento, inclusive antes do fechamento. A 1.9.0 deverá listar transferências existentes para o cartão e oferecer alocação explícita na fatura aberta/futura ou fechada correspondente. Se o usuário ainda não souber qual fatura é, manter como pagamento não alocado, com data e saldo registrados. Não inferir fatura por valor/data, nem exigir pagamento integral.
- Uma mesma transferência pode ser dividida entre duas faturas com confirmação, sem exceder o valor original; múltiplas transferências podem quitar uma fatura. Pagamentos legítimos de mesmo valor/data continuam distintos por ID; a mesma operação/alloc não pode aparecer duas vezes. Uma transferência editada ou desfeita que esteja alocada deve ter vínculos validados/explicitamente removidos ou ajustados antes da gravação; se conflito remoto, preservar o histórico financeiro e desabilitar indicação de quitação até resolver. Não apagar transferência ao remover apenas a associação.
- Exemplo: compra R$ 1.000 vinculada ao ciclo, três transferências R$ 300, R$ 200, R$ 500 já existentes: saldo da fatura passa a R$ 700, R$ 500, R$ 0, despesa continua R$ 1.000 e caixa sai exatamente R$ 1.000. Antes do fechamento, estrutura continua aberta; depois de fechado e reconciliado, status quitada. Fatura pode ser conciliada sem extrato importado.


**Etapa 7C — proposta em homologação:** motor V5 isolado com ciclos, parcelamentos, alocação parcial/antecipada, fechamento com fotografia, conciliação, guard de ledger e adaptador Assessor (sem conexão operacional), interface sintética fora do deploy. 168 testes locais aprovados (147 regressões + 21 específicos). Ver [docs/CICLO-7C.md](docs/CICLO-7C.md). Integração efetiva às rotas produtivas, sincronização V5, homologação física e autorização de promoção permanecem no gate 7D; reabertura e estornos não ativados.

### C7.6 — Migração V4 → V5 e preservação (gate obrigatório de aprovação)

**Motivo:** normalizeDB atual usa DB_VERSION, SYNC_COLLECTIONS é fixa e syncMergeDatabases mescla por ID/carimbo; adicionar vínculos como simples campos desconhecidos sem proteção de versão pode perder dados em cliente antigo. A proposta é V5 aditiva, com leitor/migrador explícito V4/V5; a versão vigente 1.8.2 permanece V4 até autorização/ativação, sem mudança neste PR.

1. **Prévia e preparação:** inventariar versão, contagem/IDs e somas dos registros existentes (contas, categorias, lançamentos, grupos de parcelas, transferências, fechamentos, eventos, tarefas, metas, recorrências, templates, chat, settings, meta.sync e tombstones). Reconciliar os snapshots V4 de todos os aparelhos ativos antes de ativar V5. Exibir pendências de autorização, aparelho offline/antigo, backups indisponíveis e referências inválidas. Não presumir que um dispositivo não observado esteja atualizado. Não transmitir os dados a serviço novo nem ao repositório público.
2. **Rollout em duas fases:** 1.9.0 deve conseguir ler/operar legado V4 sem ativar recursos V5 até confirmação, sem normalização antecipada que altere a versão/snapshot. Atualizar todos os aparelhos usados, encerrar abas antigas, exportar backup e executar sync V4 confirmado. Só depois ativar V5 de forma explícita. Enquanto migração está em execução, bloquear gravações/sync automáticos simultâneos, confirmar base não modificada (snapshot/carimbo), usar lock quando disponível e verificação otimista.
3. **Backup obrigatório:** antes de qualquer gravação, preservar JSON bruto V4, schema, timestamp, contagens e digest; confirmar leitura idêntica e disponibilizar exportação privada. Preservar as cópias Drive V4 e backups existentes; não sobrescrever automaticamente a única recuperação pré-migração. Falta de espaço, erro de serialização, schema imprevisto ou backup não confirmado cancela a migração, sem alteração da base.
4. **Transformação pura, idempotente:** copiar todas as coleções existentes e metadados, acrescentar as novas coleções vazias; preparar perfis por conta credit usando ID determinístico só quando a existência da conta tiver sido confirmada, com limite/regras desconhecidos. Não preencher limites, vencimentos, compras, faturas, baixa, saldo inicial ou vínculos históricos por chute. Gerar prévia de candidatos (compras/parcelas, transferências banco→cartão, despesas suspeitas em contas não crédito) somente para conciliação manual. Não criar registros financeiros, reclassificar ou excluir nenhum original; não alterar IDs, amount, date, accountId, categoria, installment.group/index/total, notes, deleted markers ou carimbos existentes.
5. **Validação antes do commit e atomicidade:** comparar contagem/IDs/hash canônico dos blocos originais e somas por conta, categoria, mês, data de corte e transferências, incluindo futuros. O resultado deve ser igual centavo a centavo à V4 antes da ativação. Conferir dependências, IDs únicos, recuperação, vínculos sem órfãos e schema. Só depois persistir V5 em uma gravação confirmada no localStorage, reler/validar e ativar os recursos. Se falhar, restaurar estado em memória e base anterior a partir da cópia comprovada; nenhuma confirmação de sucesso/sync. Reexecutar migração V5 não cria perfis, faturas ou vínculos repetidos.
6. **Compatibilidade e snapshots antigos:** 1.8.2 rejeita schema futuro nas rotas verificadas, mas um aparelho offline antigo ainda pode gravar/mandar V4 antes de descobrir V5. Não confiar apenas na rejeição local nem permitir cliente V4 sobrescrever V5. Novo cliente envia somente V5 após ativação e validações. Listar snapshots antigos na Central de segurança, registrar revisão/hash dos snapshots V4 reconciliados; ignorar apenas cópia antiga comprovadamente idêntica à já incorporada. Snapshot V4 novo/alterado/desconhecido após ativação entra em quarentena de leitura, pausa upload/automática e requer prévia de diferenças em lançamentos, edições e exclusões; incorporar seletivamente com backup e confirmação, nunca substituir coleções V5. Como Drive é distribuído sem coordenador central, a promoção exige controle dos aparelhos pelo proprietário; testes de corrida/versões e política explícita de atualização são bloqueadores.
7. **Rollback e recuperação:** código anterior não abre V5 como V4 para escrita. Rollback de release precisa cliente que leia V5 em modo seguro ou recuperação V4 explícita a partir da cópia pré-migração, precedida por exportação integral de V5. Reverter pode perder alterações feitas após migração; não rebaixar nem sobrescrever dados automaticamente. Recuperação seletiva de conta/cartão/item/fatura/alocação valida dependências e valores, protege fechados e requer prévia, confirmação e backup. Testar restore de coleções novas e V4 sem migrar parcialmente. Não encerrar Ciclo 7 sem prova desses processos.

### C7.7 — Sincronização, concorrência e invariantes

- Incluir novas coleções, chaves de tombstone, verificação de referências, contagens de diagnóstico e backups/exportação em todas as rotas existentes (load, save, normalize, merge, import, restore, snapshot Drive, recuperação seletiva e relatórios). Não usar somente meta local como persistência sincronizada. Nenhuma nova conta ou data sensível pública.
- IDs determinísticos para cartão, fatura, vínculo de item e alocação; dois aparelhos gerando mesma competência não duplicam, repetição de operação deriva os mesmos IDs. Para alterações de configuração de ciclo, fechamento/reabertura, vínculos de item e alocação financeira, conflito semântico não pode ser resolvido silenciosamente só com carimbo “mais recente”; mostrar os candidatos e exigir resolução explícita com histórico.
- Após merge, validar invariantes cross-collection: cartão ativo/perfil único, conta e transação válidas, fatura pertence ao cartão, item <= uma fatura, valor de fechamento não diverge, alocações não excedem transferência, status não assume quitação se houver conflito. Se invalidação, preservar cópias/registro original, pausar upload da base conflitante e exibir diagnóstico; não truncar, deduplicar por descrições/valores ou criar lançamento de compensação. Resolver localmente com revisão e backup antes de retomar. Testar edição concorrente, exclusão e IDs iguais, depósitos independentes e pagamentos iguais de IDs diferentes.
- Proteger rotas genéricas (transações, edição parcelada em grupo, Assessor, undo, exclusão, categorias/contas, import e recuperação), não apenas a UI de Cartões. Evitar acesso a dados após troca de aparelho sem trazer o estado de fechamento. Mutex por instância não é garantia de concorrência entre devices.

### C7.8 — Entregas controladas / plano de PRs futuros

**Etapa 7A — implementação isolada proposta:** contratos V5, prévia/migrador, backup verificado, classificação de snapshots, prévia de conflitos e preparação de rollback em ambiente sintético. Schema operacional 4 e ativação desativada; sem integração do V5 às rotas produtivas até os gates posteriores. Detalhes e limitações em [docs/CICLO-7A.md](docs/CICLO-7A.md). Testes locais: 86 núcleo + 28 interface + 18 V5 = 132 aprovados; PR/CI a validar.

| PR proposto | Escopo | Gate de avanço |
| --- | --- | --- |
| 7A | Fundação V4/V5, migração explícita e backup, contratos/invariantes, compatibilidade/testes sintéticos; nenhuma UI de faturas ativada | Validar promoção, falhas, rollback, snapshots antigos e sincronização antes de permitir ativação real. Revisão/CI verdes e aprovação do proprietário; não publicar schema novo isoladamente sem teste do fluxo. |
| 7B | P11.2 cadastro, termos revisionados, limite estimado, arquivamento, UI e validação | Nenhuma regressão de saldo/vínculos, revisão de ergonomia e atualização de aparelhos. |
| 7C | P11.3 ciclos, itens, associação manual de pagamentos, fechamento, status e conciliação, regras de proteção | Testes de data, centavos, histórico, pagamentos antecipados e concorrência; integração com 7A/7B. |
| 7D | Validação integrada, segurança, documentação e release 1.9.0 | CI verde, backup/restore, atualização física controlada iPhone/tablet/PC e teste real de sincronização com dados fictícios ou cópia de teste; aprovação técnica e do proprietário antes de merge/deploy. |

Execução em branches isoladas e PRs com revisão, sem merge pelo agente. 7A–7C podem usar branch de integração e feature flag desativada, evitando publicar uma migração incompleta a produção. O proprietário decide quando promover 1.9.0 e ativar V5. P11.4/P11.5 só entram depois da base validada; testes finais de P11.6 não dispensam regressões de segurança em cada etapa. Prototipagem P10 pode seguir separadamente sem tocar dados.


**Etapa 7D — candidato integrado em homologação (não encerrada):** controlador persistente isolado, locks, guard de ledger, backups verificados, recuperação seletiva, quarentena e merge V5 de três vias com transporte CAS simulado; UI comum de cartões, faturas, Assessor e segurança fora do deploy. 187 testes locais aprovados (168 regressões + 19 específicos). Ver [docs/CICLO-7D.md](docs/CICLO-7D.md). Produção V4 permanece inalterada. Adaptador efetivo Drive V5 por dispositivo, integração às rotas operacionais, OAuth e homologação física são bloqueadores; sem promoção 1.9.0 ou migração real antes de nova aprovação.

**Continuação 7D em branch de revisão:** transporte Drive V5 por snapshots imutáveis de cada aparelho, leitura verificada, mesclagem por ancestral e rotas genéricas de gravação protegidas no candidato isolado. Testes HTTP simulados e integração com a UI de homologação; ver [docs/CICLO-7D-DRIVE-V5.md](docs/CICLO-7D-DRIVE-V5.md). **Pendente:** encaminhar todos os fluxos do aplicativo operacional ao controlador assíncrono, executar OAuth/Drive real em pasta de teste e validar nos aparelhos. O recurso segue fora do deploy, com migração V5 desativada.

**Interface financeira do candidato:** lançamentos fictícios já podem ser criados, editados, excluídos e desfeitos mediante prévia, confirmação, backup e validação dos vínculos pelo controlador V5 no laboratório isolado. Isso não substitui as telas de produção V4 nem encerra o bloqueio de integração assíncrona dos demais fluxos.

**Continuação 7D — proposta 1.8.6:** o formulário real de lançamentos e a revisão financeira do Assessor compartilham um planejador puro com o candidato V5; a produção continua gravando em V4. O candidato recebeu lote assíncrono protegido, desfazer por revisão, importação revisada, agendador opt-in, rota OAuth isolada com verificação da pasta e política conservadora de retenção (sem excluir snapshots). 201 testes locais aprovados e emulação Chromium de três dimensões sem overflow. Ver [docs/CICLO-7D-FORMULARIOS-OAUTH.md](docs/CICLO-7D-FORMULARIOS-OAUTH.md). **Ainda pendente:** encaminhar todos os fluxos operacionais ao V5, OAuth real, testes físicos e revisão/aprovação. Não considerar a 7D concluída nem ativar a migração.

**Continuação 7D — proposta 1.8.7:** planejadores de tarefas, agenda, contas, categorias/orçamentos, metas, modelos, recorrências, fechamentos e ajustes compartilhados entre os formulários V4 e o candidato V5; desfazer do Assessor em lote, operações fictícias revisadas, novas invariantes de referência/duplicação. 208 testes locais aprovados e Chromium em três dimensões. Persistência produtiva permanece V4 e ainda faltam adaptador assíncrono da interface operacional completa, OAuth/Drive reais e testes físicos. Ver [docs/CICLO-7D-OPERACOES.md](docs/CICLO-7D-OPERACOES.md). PR #42 continua em revisão; não promover nem ativar V5.

**Continuação 7D — proposta 1.8.8:** formulários reais de Tarefas e Agenda executados em shell loopback isolado, com adaptador assíncrono V5, prévia, confirmação, backup, desfazer por recibo e rejeição de revisão obsoleta. 211 testes locais aprovados e Chromium em três dimensões. Próximo: formulários financeiros reais e demais módulos, Assessor integral, importação/recuperação e sincronização no mesmo shell; OAuth/Drive real e testes físicos permanecem gates. Ver [docs/CICLO-7D-INTERFACE-REAL.md](docs/CICLO-7D-INTERFACE-REAL.md). Sem merge ou promoção.

**Continuação 7D — proposta 1.8.9:** Finanças reais em homologação loopback: lançamentos não crédito, contas, categorias/orçamentos, metas, modelos, recorrências, fechamento diário e consultas financeiras. Confirmar lotes V5 com prévia imutável de antes/depois, backup e undo por recibo. 214 testes locais aprovados; Chromium em três dimensões. Próximos bloqueadores: operações específicas de cartões/faturas no shell, Assessor integral, importação/recuperação, preferências e timer/Drive no mesmo controlador; OAuth/Drive real e testes físicos. Ver [docs/CICLO-7D-FINANCAS-REAIS.md](docs/CICLO-7D-FINANCAS-REAIS.md). Sem merge, promoção ou migração real.

**Continuação 7D — proposta 1.8.10:** Cartões e Faturas especializados incorporados à interface de Finanças na mesma base V5; compras/transferências reais dos formulários, associação explícita de pagamento pelo Assessor, parser real com planejamento puro e lote de operação/histórico, undo por revisão. 217 testes locais aprovados; Chromium em três dimensões. Próximo: importação/recuperação, preferências completas e sincronização automática no mesmo shell; OAuth/Drive real e testes físicos continuam gates. Ver [docs/CICLO-7D-CARTOES-ASSESSOR-REAIS.md](docs/CICLO-7D-CARTOES-ASSESSOR-REAIS.md). Sem merge, promoção ou migração real.

**Continuação 7D — proposta 1.8.11 (P1/P2):** Central de Segurança no shell real, importação/recuperação seletiva V4/V5 com diff por registro, proteção de vínculos/parcelas, backups manuais, exportação de cópias e arquivo de referências com SHA-256, retenção integral e alerta de espaço; política Drive 400/500 sem exclusão. 222 testes locais aprovados, Chromium em três dimensões. Recuperação especializada de cartão protegida; próximo: sincronização automática V5 no mesmo shell, OAuth/Drive real e homologação física. Ver [docs/CICLO-7D-SEGURANCA-REAL.md](docs/CICLO-7D-SEGURANCA-REAL.md). Sem merge, promoção ou migração real.

### C7.9 — Matriz mínima de critérios de aceite

| Caso | Critério verificável |
| --- | --- |
| V4 realista sintético | Migração preserva 100% dos IDs, coleções, campos financeiros, tombstones, parcelas e saldos por conta/mês; sem faturas fictícias ou alteração de histórico. |
| Falhas | Quota, backup indisponível, JSON inválido, storage falhando, concorrência local ou reload no meio: originais preservados, nenhuma confirmação indevida/estado parcial. |
| Versões | V4 → V5 idempotente, V5 rejeita downgrade/restore incompatível; aparelho antigo offline com alterações posteriores em V4 é identificado e reconciliado, sem sobrescrever V5. |
| Cartões | Dois cartões do mesmo emissor podem coexistir por IDs diferentes; cadastro/edição/arquivo não altera compras; limites desconhecido/zero, excesso e revisão datada testados. |
| Datas | Antes/no/depois do corte (include/exclude); fechamento 29/30/31, fevereiro comum/bissexto, dezembro/janeiro, mesma/próxima competência; nenhum dia duplicado ou faltante. |
| Compras e parcelas | R$ 100 em 3 parcelas soma R$ 100; primeira e posteriores competências seguem ciclo confirmado; parcelas legadas sem data original não são inventadas. |
| Faturas | Uma competência por cartão e ID estável, total coerente; visualizar futuro não grava transação; aberto, fechado, parcial, quitado e atrasado inequívocos; fatura aberta paga antecipadamente continua aberta. |
| Alocações | R$ 300 + R$ 200 + R$ 500 em uma fatura de R$ 1.000; pagamento antes do fechamento, atraso, excesso não alocado, mesma data/valor legítimos, dividir transferência entre faturas, impedir exceder valor original. Despesa e dinheiro do banco não são duplicados. |
| Conciliação | Valor esperado e informado e diferença auditáveis, crédito/saldo inicial não duplicado; alteração de termos não move fatura fechada, revisão obrigatória, edição/undo/import e restore não quebram vínculo. |
| Merge | Dois devices criam mesma fatura, alocam pagamento em ciclos conflitantes e editam/excluem itens vinculados; sem perda/duplicação ou escolha silenciosa, sincronização pausada e revisão possível. |
| Regressão e interface | 113 testes atuais devem continuar passando + novos testes específicos; verificar recuperação, busca, orçamento, transferências, projeção legada identificada e demais recursos. Validar layout/teclado/toque no PC/tablet/iPhone; funcionamento offline; backup e OAuth reais em ambiente/cópia de teste. |

**Definição de pronto:** todos os invariantes passam com evidência; CI e testes locais verdes, nenhuma perda ou dupla contabilização, migração e recuperação comprovadas, fatura e limite claramente distinguidos de caixa bancário, pagamentos registrados e alocados sem executar transações reais. Não considerar publicação concluída até deploy verde. Aprovação do proprietário necessária tanto para a implementação do V5 quanto para a ativação/migração nos seus aparelhos.


**Continuação 7D — proposta 1.8.12 (P3/P4):** sincronização manual/automática (60 s) no shell real V5 somente em rota de homologação OAuth, com identidade e namespace por pasta/aparelho, bloqueio de Client ID produtivo, verificação de pasta, token em memória, atualização de estado após falha e ancestral confirmado obrigatório. 225 testes locais; protocolo GIS/Drive simulado em Chromium. OAuth/Drive **reais** e homologação física ainda pendentes de credencial/teste humano. Consultar [docs/CICLO-7D-SYNC-OAUTH-REAL.md](docs/CICLO-7D-SYNC-OAUTH-REAL.md). Sem merge, promoção ou migração.

**Correção 7D — proposta 1.8.13:** sincronização manual/automática sem bloqueio por área integrada, com proteção de rascunhos e revisões; 227 testes locais aprovados. Validação E2E e confirmação física com Drive real seguem gates. Homologação isolada autorizada; sem merge ou migração produtiva.

**Correção 7D — proposta 1.8.14:** reconciliação causal comprovada por snapshots, sem desempate por relógio, com revisão explícita de conflitos de registro, reavaliação de falsa quarentena, exclusões e recuperação entre três dispositivos simulados. 238 testes locais; confirmação física desta versão permanece gate. Sem merge/migração.

**Correção 7D — proposta 1.8.15:** auditoria de migração e réplicas V4, ensaio offline de recuperação integral, checkpoint verificável do Drive sem poda e revisão explícita de divergências V4. 247 testes locais; validação física e paridade integral ainda são gates. Sem merge ou ativação.

**Correção 7D — proposta 1.8.16:** restauração de Início, busca, FAB, ajustes revisados, recorrências pendentes e lembretes em primeiro plano; proteção de rascunho entre áreas. 252 testes locais. Gates restantes: ensaio físico Safari/Drive, offline PWA, notificações nativas e decisão explícita sobre fluxos de substituição integral. Sem merge ou ativação.

**Correção 7D — proposta 1.8.17:** PWA isolada com cache SHA-256 e atualização sem ativação forçada, reabertura offline da pasta verificada, reconexão à mesma identidade, cópias de rascunhos e retomada de sync opt-in. 258 testes locais. Gates físicos Safari/PWA/Drive, notificações nativas e vibração ainda pendentes. Sem merge ou ativação.

**Correção 7D — proposta 1.8.18:** auditoria técnica e protocolo de migração/reversão em `docs/CICLO-7D-AUDITORIA-FINAL-V5.md`. Conservação financeira, bloqueio de simulação produtiva, reconciliação explícita, verificação de inventário de reversão e validação antes de upload. 264 testes locais. Decisão NO-GO em produção até gates físicos/Drive/compatibilidade e aprovação separada. Sem merge ou ativação.

**Planejamento 1.9.0 — migração controlada (20/12/2026):** proprietário declarou três verificações físicas concluídas na 1.8.18 (sync entre dispositivos, offline/reabertura/reconexão, backup na Central); CI do candidato verde. Evidências não se estendem a todos os testes físicos ou à base real. Plano registrado em [docs/PLANO-MIGRACAO-CONTROLADA-1.9.0.md](docs/PLANO-MIGRACAO-CONTROLADA-1.9.0.md), dividindo ponte RC1, migração ensaiada RC2, prontidão RC3, futura distribuição em V4 e ativação separada em janela controlada. GO planejamento; NO-GO ativação, sem alteração de código, deploy, merge ou migração. Próxima autorização: implementação somente da RC1.


**Candidato 1.9.0-RC1 (20/12/2026):** ponte V4/V5 implementada no PR #42: reconhecimento explícito de schema, preservação do original, bloqueio de normalização/gravação/merge/upload/recuperação incompatíveis, revalidação antes da confirmação de importação, cache versionado e sem ativação forçada. V4 segue padrão; V5 somente demonstração isolada. 270 testes locais aprovados (93 smoke, 28 UI, 149 módulos), incluindo seis novas verificações RC1. CI remoto, homologação física atualizada e o teste de transição de um SW antigo permanecem gates independentes. Nenhuma ativação ou merge; RC2 depende de autorização e confirmação física RC1. O bloqueio vale para clientes RC1, não para instalações antigas offline; fences e reconciliação entre escritores são escopo RC2.


**Candidato 1.9.0-RC2 (20/12/2026):** ensaio controlado implementado no PR #42, com diário de migração, fonte/backup/candidato imutáveis, revisão e lock local, congelamento e atestação de escritores fictícios, quarentena/revisão de diferenças, bloqueio de aparelho desconhecido, retomada idempotente após falhas e reversão sem apagar dados. Central de Segurança oferece ensaio completo e passos individuais/exportação. 287 testes locais (93 smoke, 28 UI, 166 módulos), 17 novos RC2. CI remoto e homologação física RC1/RC2 são gates independentes; nenhum resultado físico não confirmado foi marcado como concluído. Sem lock global no Drive, sem merge, sem distribuição ou ativação em produção. Próxima fase: RC3, prontidão operacional após validações e autorização.


**Candidato 1.9.0-RC3 (20/12/2026):** auditoria técnica de prontidão e regressões corrigidas: namespace Drive fail-closed, rechecagem de réplicas V4 e limites antes de envio, navegação PWA na versão instalada, validação de rascunhos, controles concorrentes de sync e gate do workflow Pages somente main. Central de Prontidão é somente leitura, verifica schema/finanças/backups/restauração e revisão, exporta checklist sem dados pessoais e mantém NO-GO. 301 testes locais (93 smoke, 28 UI, 180 módulos; 14 novos RC3). CI remoto e validações físicas RC1/RC2/RC3 são gates distintos; nenhuma verificação física pendente convertida em aprovada. Ver [gates definitivos](docs/PLANO-MIGRACAO-CONTROLADA-1.9.0.md#9-rc3--auditoria-técnica-de-prontidão-20122026). Sem merge, sem distribuição ou ativação produtiva. Próximo passo: fechar evidências físicas, revisar inventário e solicitar autorização específica de distribuição V4, jamais ativar V5 por esta RC.


**1.9.0 — versão estável preparada (20/12/2026):** RC1/RC2/RC3 consolidadas, identificadores 1.9.0 alinhados e regressão local 305/305 (93 smoke, 28 UI, 184 módulos). Política versionada `release-policy.json` mantém distribuição desautorizada; workflow da candidata exige main + CI + gate explícito V4 antes de Pages. Auditoria API: main protegida, check `test` exigido para todos, auto-merge do repositório desativado; configuração administrativa detalhada não acessível (403). Main e dados reais intocados; V4 ativo, V5 somente homologação fictícia. Próximo gate: validar fisicamente RC1/RC2/RC3 e 1.9.0 na homologação, confirmar todos os critérios de distribuição e obter autorização distinta. Sem merge, publicação produtiva ou ativação.

**Revalidação autônoma do laboratório 1.9.0 (20/12/2026):** corrigida a rota local de quatro módulos RC2/RC3 ausentes, com regressão do grafo de imports incluída no CI. 306 testes automatizados (93 smoke, 28 UI, 185 módulos). Chrome remoto em preview local, somente dados fictícios: revisão 1→2 na criação de tarefa, revisão 3 após backup, tarefa e rascunho presentes após recarregar, SHA-256 e ensaio RC2 de reversão confirmados; diagnóstico RC3 11 verificados / 0 bloqueados / 17 pendentes. Sem equivalência a Safari/PWA, OAuth/Drive real ou outras verificações físicas. Nenhuma mudança no pacote HTTPS publicado, no código produtivo, na política de release ou no schema; sem merge/ativação.

**Preparação da publicação V4 da 1.9.0 (20/12/2026):** PR #42 mesclado com autorização específica; main `305c16f1d2bc398e829d28b34630e8efe572f515`, CI pós-merge verde e deploy pulado. Última publicação identificada: 1.8.5. Ensaio reproduzível de pré-publicação 5/5 (avanço 1.8.5→1.9.0 V4, leitura pela versão anterior, mesclagem sintética, proteção de formatos incompatíveis, worker/manifest de assets). Ver [protocolo de preparação e reversão](docs/PRE-PUBLICACAO-V4-1.9.0.md). Sem autorização de distribuição, dados reais não acessados, verificações físicas mantidas pendentes e V5 desativado.

**Piloto privado V5 — checkpoint de segurança (20/12/2026):** módulo de preparação e reverificação isolada, com cópias independentes, SHA-256, ensaio de migração/reversão, conservação de inventário/finanças, detecção de alterações tardias e bloqueio de autorização. Ver [protocolo](docs/PLANO-PILOTO-V5-PRIVADO.md). Não constitui lock global de escritores nem ativação. V4 permanece ativa, distribuição e ativação seguem desautorizadas; evidências físicas pendentes continuam pendentes.

**Isolamento do transporte V5 — ensaio (20/12/2026):** guarda de namespace independente e privado, checkpoint fixado por SHA-256, observação integral e somente leitura da origem legada, bloqueio de destino incorreto, ancoragem do histórico no candidato e quarentena após alteração concorrente. Motor de sincronização integrado ao adaptador simulado, preservação da edição local comprovada. Nenhuma pasta operacional ou credencial produtiva criada; V4 ativa, V5 desativada. [Protocolo e limites](docs/PLANO-PILOTO-V5-PRIVADO.md).

**Inicialização e reversão V5 — integração ensaiada (20/12/2026):** coordenador com diário durável, guarda de V4 local não inventariada, confirmação por recibo/leitura após falha, bloqueio de reenvio ambíguo, arquivamento de diferenças legadas e exportação conjunta de V4/V5/histórico remoto. Integrado ao transporte isolado simulado; sem alterações ao shell produtivo, credenciais, release policy, distribuição ou schema ativo. Ver [protocolo](docs/PLANO-PILOTO-V5-PRIVADO.md).


### P0 — Recuperação da inicialização PWA (1.9.6, PR #54)

- Incidente no iPhone: HTTP 503 por cache incompleto; a antiga rotina não tentava recuperação pela rede.
- Correção: precache integral verificado por SHA-256, reparo de recursos ausentes/contaminados da própria versão, recuperação visual, preservação do cache estável anterior, verificação de atualização sem ativação forçada, e recuperação legada via recover.html.
- V4 e chaves de armazenamento preservados; V5 desativada; sem limpeza da base do aparelho. CI #86 aprovado (370/370 verificações); autorização específica da publicação 1.9.6 V4 concedida em 21/12/2026, com exceção estrita para verificações físicas pendentes. CI #88 e deploy Pages #55 concluídos; PR #54 integrado com 370/370 verificações. Em 21/12/2026, o proprietário confirmou a recuperação no iPhone; demais verificações físicas não comprovadas permanecem pendentes. V5 permanece desativada.
