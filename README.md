# Vida+ — Finanças, Agenda, Tarefas e Assessor Pessoal

Site (PWA): **https://althp.github.io/VIDA-/** — repo: `Althp/VIDA-` (público).

**Produção: VIDA+ 1.10.3 — vidro mais leve.** PR #61 integrado, CI #103 verde e deploy Pages #62 concluído (401/401 verificações); V4 ativo, V5 desativada. Verificações físicas pendentes.

**Produção 1.10.5:** PR #63 integrado; CI e deploy Pages concluídos. V4 ativo, V5 desativada; validação física pendente com autorização do proprietário.

**Candidata 1.10.6 — dispositivos e sessões temporárias:** antes de sincronizar numa guia anônima, ative o modo temporário no painel Drive. A sessão mantém um escritor independente, não conta como dispositivo permanente e verifica os registros no Drive antes de confirmar o envio. Consultas já cobertas por um snapshot remoto idêntico não criam arquivo novo. Em um aparelho permanente, selecione dispositivos antigos e consolide: gravação e leitura confirmadas, origens arquivadas por metadados sem apagar nem excluir da mesclagem. Temporários sem atualização há 24 horas são consolidados e arquivados automaticamente por um aparelho permanente. Nomes são metadados do Drive. Arquivos antigos continuam consumindo espaço, por segurança; não são excluídos. Schema V4 e V5 desativada, publicação ainda bloqueada.

**Candidata 1.10.5 — auditoria visual:** gráficos lado a lado quando ambos preenchidos, metas fluidas, filtros compactos, fechamento com semântica correta, projeção com escala monetária, alertas legíveis e diálogos de PC centralizados. Schema V4 e V5 desativada; publicação bloqueada até validação e autorização.

**Candidata 1.10.4 — densidade adaptativa no PC:** cartões isolados em largura integral, agenda/metas compactas pareadas somente quando adjacentes, indicadores em linha com quebra responsiva, gráficos alinhados com altura limitada e meses sem movimento identificados como zero, contas fixas e lançamentos recentes fluidos. Estados vazios compactos com ações preservadas. Sem alteração dos dados; CI #104 verde (403/403), autorização explícita em 21/12/2026, condicionada a novo CI e deploy. Verificações físicas pendentes.

App completo em HTML/CSS/JS (mobile-first, em português) empacotado para iOS com Capacitor. Os dados ficam no aparelho (`localStorage`) e podem ser sincronizados opcionalmente com uma pasta privada do Google Drive.

## Funcionalidades

- **Início**: saldo total, receitas/despesas do mês, insights automáticos, ações rápidas, próximos 7 dias (eventos, tarefas e contas fixas), metas e acesso ao assessor.
- **Finanças**: contas (corrente, dinheiro, poupança), transações (despesa, receita, transferência) com parcelamento (até 24x, com edição/exclusão da compra inteira e indicação "Parcela i/n"), busca e filtros, exportação CSV (com coluna Parcela), orçamentos por categoria, metas de economia com depósitos, contas fixas recorrentes, fechamento diário por conta e comparação mensal, modelos reutilizáveis de receita/despesa e projeções de caixa de 30/90 dias.
- **Inteligência financeira (1.9.7)**: Finanças → Inteligência, com saldo líquido registrado, gráficos de evolução e comparação de categorias, filtros, padrões de gastos recorrentes, alertas baseados em registros e exportação do relatório; Assessor atende consultas locais sobre os indicadores. Sem integração bancária, nova persistência ou migração.
- **Agenda**: calendário mensal, eventos com horário, local, cor, observações e lembretes (notificação nativa no iOS), tarefas e contas fixas do dia.
- **Tarefas**: adição rápida, filtros (abertas, hoje, próximas, concluídas), prazos, hora e prioridade.
- **Assessor**: chat em linguagem natural. Exemplos:
  - `gastei 45,90 no mercado`
  - `recebi 3000 de salário`
  - `comprei o tênis em 3x de 100` (compra parcelada em 3 meses)
  - `apaga o último gasto` (com botão **Restaurar**)
  - `Reunião amanhã às 15h`
  - `consulta médica dia 20 às 10:30`
  - `lembrar de pagar aluguel dia 5`
  - `meta de 5000 para viagem`
  - `orçamento de 500 para alimentação`
  - `conta fixa de 1200 de aluguel todo dia 5`
  - `quanto gastei este mês?`, `quanto gastei no mercado?`, `qual meu saldo?`, `o que tenho amanhã?`, `quanto falta para a meta viagem?`, `resumo do mês`, `minhas metas`, `minhas tarefas`, `quais minhas contas fixas?`
  - Toda ação de criação pode ser desfeita pelo botão **Desfazer** na própria mensagem.
- **Ajustes**: nome, tema (claro/escuro/automático), notificações, vibração (haptics), categorias personalizadas, dados de exemplo, exportar/importar backup, **sincronizar no Google Drive** e apagar tudo.

## Estrutura

```
www/                 app web (arquivos carregados pelo Capacitor e pelo GitHub Pages)
  index.html
  styles.css
  manifest.webmanifest
  sw.js              service worker (cache offline no navegador, cache vinculado à versão)
  _headers           cabeçalhos de segurança/cache para Cloudflare Pages (opcional)
  js/core.js         utilitários, armazenamento, cálculos, UI base, notificações, backup automático
  js/finance.js      telas e formulários de finanças
  js/agenda.js       calendário e eventos
  js/tasks.js        tarefas
  js/home.js         tela inicial
  js/assistant.js    processamento de linguagem natural do assessor
  js/sync.js         central de segurança e sincronização no Google Drive
  js/drive-config.js Client ID OAuth público (configuração do app)
  js/main.js         estado global, navegação, FAB, lembretes e atualização da PWA
  icons/             ícones gerados
assets/              ícones e splash para o Capacitor
tools/make-assets.ps1  gera ícones e splash
tools/serve.mjs        servidor local de preview sem dependências
tools/bump-version.mjs sobe a versão e sincroniza app, package e service worker
tools/export-csv.mjs   gera o CSV de lançamentos no PC a partir de um backup JSON
tools/smoke-test.mjs   testes automatizados do núcleo, assessor, backup e versão
tools/ui-test.mjs      testes de interface com jsdom
.github/workflows/ci.yml   roda npm test em Pull Requests
.github/workflows/pages.yml  testa e publica www/ no GitHub Pages somente na main e com política de distribuição V4 aprovada
.github/workflows/ios.yml  build do IPA sem assinatura (manual)
capacitor.config.json
ROADMAP.md           fases de publicação (GitHub Pages), atualização e proteção de dados
```

## Rodar no computador (preview no navegador)

```powershell
npm run preview
```

Abre um servidor local em `http://localhost:3000` servindo `www/`. Também é possível abrir `www/index.html` diretamente ou usar `npx serve www`.

No navegador não há notificação nativa do iOS; o lembrete aparece como aviso dentro do app com a aba aberta. Os dados de `localhost` ficam separados dos dados do celular — use **Ajustes → Exportar/Importar** para transferir.

## Testes

```powershell
npm test
```

Executa duas suítes:

- `tools/smoke-test.mjs` (85 testes) — carrega os módulos em `vm` e valida lançamentos, CSV, backups, versão, mesclagem Drive simulada entre aparelhos, conflitos, exclusões, modelos, projeções, migração v3 → v4 e bloqueio de snapshots de schema futuro e regressões de primeira sincronização.
- `tools/ui-test.mjs` (28 testes) — monta o app no jsdom e simula navegação, lançamentos, calendário, backup, modelos (criação/edição/uso/exclusão), projeção 30/90 dias e painel Drive.

Individualmente: `npm run test:smoke` e `npm run test:ui`. O GitHub Actions roda `npm test` em Pull Requests (`.github/workflows/ci.yml`) e antes de cada deploy no Pages (`.github/workflows/pages.yml`).

## Publicar no GitHub Pages

O workflow `.github/workflows/pages.yml` roda os testes e publica a pasta `www/` no GitHub Pages a cada push na `main`.

1. No GitHub, abra **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Faça push/merge na `main` (ou rode **Actions → Deploy GitHub Pages → Run workflow**).
3. A URL fica `https://SEU_USUARIO.github.io/VIDA-/` (para `Althp/VIDA-`: `https://althp.github.io/VIDA-/`).
4. No iPhone, abra a URL no **Safari** → **Compartilhar → Adicionar à Tela de Início** para instalar como PWA.

Observações:
- **Repositório público**: o código e o histórico ficam visíveis para qualquer pessoa. O GitHub Pages publica o site em uma URL pública; os dados cadastrados continuam armazenados localmente no aparelho e não são enviados ao repositório. Não coloque informações pessoais ou segredos no código, issues ou commits.
- O arquivo `www/_headers` é específico do Cloudflare Pages e é ignorado pelo GitHub Pages (sem efeito colateral).
- Previews por branch/PR e rollback com 1 clique: só no Cloudflare Pages (alternativa documentada no `ROADMAP.md`); no GitHub Pages o rollback é `git revert` + push.
- Todos os caminhos são relativos, então o app funciona na subpasta `/VIDA-/` (manifest, ícones, `sw.js` e scripts).

### Atualização, backup e rollback

- **Regra obrigatória:** cada atualização enviada ao GitHub deve incrementar o número da versão, inclusive mudanças de configuração e documentação. Use `patch` por padrão; use `minor` para funcionalidades novas e `major` para mudanças incompatíveis. Não publique duas atualizações diferentes com o mesmo número.
- **Nova versão**: `npm run bump -- patch` (ou `minor`, `major` ou uma versão explícita como `1.5.1`) atualiza `package.json`, `package-lock.json`, `APP_VERSION` em `www/js/core.js` e `CACHE` em `www/sw.js` (`vidaplus-<versão>`). Use `--dry-run` para só simular. O `npm test` falha se ficarem diferentes.
- Após alterações em qualquer recurso estático ou incremento de versão, execute `npm run pwa:integrity` para regenerar os hashes do bundle. `npm test` valida o manifesto e a recuperação do PWA.
- A atualização só ativa quando todas as janelas da versão anterior fecham: salve rascunhos e sincronize antes de fechar. O service worker repara arquivos ausentes só com bytes SHA-256 da própria versão, preserva o cache estável anterior e exibe recuperação com botão se a rede não puder fornecer a versão correta. Não desinstale nem limpe o armazenamento. Para forçar a verificação em clientes legados com tela 503, abra `/VIDA-/recover.html` conectado e siga a instrução de fechamento das janelas. Em **Ajustes → Procurar atualização** dá para forçar a checagem; a versão atual aparece no rodapé de Ajustes.
- **Backup automático**: antes de qualquer migração de schema ou importação, o app guarda o JSON anterior em `vidaplus.autobackup`, restaurável em **Ajustes → Restaurar backup automático**.
- **Lembrete de backup**: a Home mostra um aviso se você nunca exportou ou se passou de 7 dias desde o último backup; Ajustes mostra a data do último backup.
- **Exportar CSV no PC**: `npm run csv -- caminho\backup.json` (ou `npm run csv -- -` lendo da entrada padrão) gera `vidaplus-lancamentos-AAAA-MM-DD.csv` com o mesmo formato do app; opcionalmente passe o arquivo de saída como segundo argumento.
- **Rollback**: `git revert <commit>` + push na `main` (o Pages republica automaticamente o commit anterior).
- Fluxo **PC ↔ celular**: exporte no celular → importe em `http://localhost:3000` (`npm run preview`) → edite no PC → exporte → importe no celular. Origens diferentes (`localhost`, `SEU_USUARIO.github.io`) têm dados separados.

## Sincronizar com Google Drive

Depois de configurar o Client ID OAuth do app, abra **Ajustes → Sincronizar no Google Drive** e toque em **Entrar no Google e sincronizar** nos aparelhos. Use a mesma conta Google em todos. Na primeira conexão, o Vida+ cria a pasta **Vida+** no Drive; cada aparelho mantém seu próprio arquivo JSON nessa pasta. Ao sincronizar, os arquivos são mesclados por registro, conflitos usam carimbos de edição, exclusões são propagadas e um backup local é salvo antes da aplicação.

A sincronização manual continua disponível e precisa de internet. A opção automática a cada minuto é desativada por padrão e só executa com o app aberto, conexão e token válido em memória; após recarregar/expirar, autorize manualmente. Sem execução confiável em segundo plano. O botão **Sincronizar agora** mostra a data e hora da última sincronização concluída com sucesso neste aparelho; o horário é local e não indica sincronização ao vivo. O login usa o escopo `drive.file`, que limita o acesso aos arquivos criados pelo Vida+; o token de acesso fica apenas em memória e não é salvo no armazenamento do app. Os dados continuam também no aparelho. A API do Drive mantém histórico de revisões do arquivo. Atualize todos os aparelhos antes de usar novos formatos: clientes antigos não conhecem coleções introduzidas posteriormente. O schema atual é v4; a versão atualizada recusa snapshots de schema futuro e protege a gravação local quando não consegue confirmar backup de migração. A compatibilidade simulada v3/v4 não garante o comportamento de uma PWA antiga instalada. Desde a versão 1.6.3, contas e categorias padrão não editadas são tratadas como inicialização, não como alteração recente; os valores personalizados existentes prevalecem, e lançamentos locais são mesclados. Na primeira sincronização de um cliente legado ainda sem arquivo próprio, padrões idênticos aos iniciais de origem ambígua cedem aos dados remotos; alterações explícitas da versão nova são preservadas. Se um registro local usa uma conta/categoria padrão excluída no Drive, a sincronização é interrompida sem substituir dados, para revisão do vínculo. Atualize todos os aparelhos: clientes antigos ainda podem reproduzir a falha e backups já sobrescritos não são restaurados automaticamente.

### Central de segurança (1.7.0)

- Abra **Início → Sincronizar no Google Drive**, ou Ajustes → Sincronizar agora.
- Diagnóstico de envio confirmado, autorização, alterações locais, versão/schema e data do arquivo observado de cada aparelho; versões antigas sem metadados aparecem como desconhecidas, nunca como status ao vivo.
- Histórico local das últimas 30 operações e resumo das cinco operações anteriores compartilhado no snapshot privado de cada aparelho; contagens de recebidos/enviados, falhas e divergências. Uma diferença não comprova edição concorrente: a regra existente por carimbo é mantida.
- Até três backups locais rotativos, além do backup automático anterior. Faça backup manual, exporte arquivos importantes ou compare registros atuais e do backup, selecione e confirme recuperação sem substituir os demais. Dependências e prévia obsoleta são validadas; se o armazenamento não confirmar o backup, a operação é interrompida.
- Após falha no upload, a mesclagem local pode ter sido aplicada e o histórico indica envio não confirmado. Repetir sincronização preserva registros. Proteção de operações sobrepostas na mesma instância e Web Locks entre abas quando disponível; alterações de outra aba detectadas antes da aplicação bloqueiam a sincronização.
- O token fica exclusivamente em memória e pode ser descartado nesta sessão. Nenhum teste simulado garante funcionamento físico/OAuth real; atualize todos os aparelhos, valide no iPhone e mantenha backups externos.

### Configuração única do Google

O proprietário do app precisa criar um OAuth Client ID do tipo **Web**, ativar a Google Drive API e adicionar `https://althp.github.io` como origem autorizada. Em `www/js/drive-config.js`, preencher `clientId` com o identificador público fornecido pelo Google. Não adicionar client secret ao repositório. Para preview local, autorizar também `http://localhost:3000`. Após configurar, publicar a versão e entrar na conta Google em cada aparelho.

Até preencher o Client ID, o botão de sincronização fica desativado. A integração usa Google Identity Services no navegador, sem servidor próprio. Não compartilhe a pasta Vida+ com outras pessoas.

## Gerar ícones e splash

```powershell
npm run assets
```

Cria os PNGs em `www/icons` e `assets` (usa `System.Drawing` do Windows).

## Gerar o IPA no GitHub Actions

O projeto não depende de Xcode local: o build acontece em um runner macOS.

1. No repositório existente, crie uma branch para a alteração, faça o commit e envie essa branch ao GitHub. Não envie diretamente para `main`: ela exige Pull Request e CI verde.
2. Depois do merge do Pull Request, abra **Actions** → **Build iOS IPA** → **Run workflow** (o workflow é manual, para não consumir minutos macOS a cada push).
3. Quando terminar, baixe o artefato **VidaPlus-unsigned-ipa** e extraia `VidaPlus-unsigned.ipa`.

O que o workflow faz: `npm install` → `npm test` → `npx cap add ios` → `npx capacitor-assets generate --ios` → `npx cap sync ios` → `xcodebuild` em Release sem assinatura → empacota `Payload/App.app` em `VidaPlus-unsigned.ipa`.

## Instalar no iPhone (Sideloadly)

O IPA gerado é **sem assinatura**; ele precisa ser assinado com uma conta Apple:

1. Instale o [Sideloadly](https://sideloadly.io) no PC e conecte o iPhone.
2. Arraste `VidaPlus-unsigned.ipa` para o Sideloadly.
3. Informe seu Apple ID e senha (ou app-specific password) e clique em **Start**.
4. No iPhone, autorize o desenvolvedor em **Ajustes → Geral → VPN e Gerenciamento de Dispositivos**.
5. Para ativar notificações, abra o app e permita as notificações em **Finanças → engrenagem → Notificações** (ou quando solicitado).

Observações:

- Com Apple ID gratuito a assinatura expira em **7 dias** e precisa ser reassinada pelo Sideloadly (os dados permanecem no aparelho). Com conta Apple Developer paga (US$ 99/ano) o certificado dura 1 ano.
- O app funciona offline; os dados ficam somente no dispositivo. Use **Ajustes → Exportar dados** para guardar um backup.
- No sideload, o ícone e o nome **Vida+** são aplicados pelo Capacitor (`capacitor.config.json`).



### Personalização e sugestões (1.8.0)

- Novo lançamento: descrição e tipo geram sugestões de categoria/conta baseadas exclusivamente no histórico local; a aplicação é opcional, editável e não grava dados até salvar.
- Início → Personalizar: escolha e ordene seis cartões, restaure o padrão ou cancele. As preferências são locais por aparelho e independentes da base financeira; segurança e backup permanecem acessíveis.
- Toque: controles de formulário com fonte adequada e botões sem ampliação por toque duplo; zoom intencional continua disponível. A validação física em Safari/PWA permanece pendente.
- Importação CSV/OFX adiada; exportação CSV existente não foi removida.
- 88 testes aprovados localmente (69 de núcleo e 19 de interface); sem alteração do schema v4.


### Auditoria geral e refinamento (1.8.1)

- Campos monetários distinguem valor inválido de zero; fechamento diário valida todas as contas antes de alterar qualquer saldo.
- Criação, edição, exclusão/desfazer de lançamentos e fechamento diário restauram a base em memória se a gravação local falhar; criação/edição e fechamento preservam o formulário para nova tentativa.
- Diagnóstico de integridade de lançamentos apenas informa problemas; não altera histórico. Projeções não criam saldos para contas inexistentes. Valores legados incompatíveis podem deixar indicadores incompletos; verifique os alertas.
- Saldos em lote com uma passagem pelo histórico; comparação de meses encerrados completos, limites de orçamento em centavos e ordenação por data/criação. Saldo total continua incluindo lançamentos futuros.
- Layout estreito, valores longos, foco e navegação acessível refinados. Renderização de navegador real e testes físicos Safari/PWA pendentes.
- 98 testes locais aprovados (75 núcleo e 23 interface). Schema v4 e sincronização Drive não alterados. P6 CSV/OFX permanece adiada.


### Correções de cartão (1.8.2 — proposta)

- No Assessor, compras com cartão/conta nomeados, pagamentos de cartão e parcelamentos ambíguos passam por revisão explícita. Confirme conta, categoria, data, valor e total ou valor por parcela. Para pagar, diga “paguei R$ 300 da fatura do cartão Nubank” e escolha a conta pagadora.
- Em Adicionar → Pagar cartão, ou Finanças → Contas, registre pagamentos já realizados, inclusive parciais/antecipados. Transferências de banco para cartão até hoje também abrem revisão; cada baixa reduz caixa e dívida, sem nova despesa. Não efetua pagamento bancário. Duas baixas semelhantes podem ser registradas com confirmação adicional.
- Parcelas em centavos exatos: informe total ou valor unitário. As datas ainda são estimativas mensais, não vinculadas ao fechamento real. Compra e pagamento não são contabilizados duas vezes.
- Candidatos antigos a pagamento de fatura registrado como despesa aparecem para revisão, sem alteração automática do histórico; não demonstram duplicidade por si só.
- A 1.8.2 não implementa ciclos, limite, status de fatura, vínculo de pagamentos por vencimento, conciliação real ou liberação de limite. A projeção não passou a prever vencimentos. Schema v4 e sync.js inalterados; testes físicos e concorrência entre dispositivos distintos pendentes.
- 113/113 testes locais (85 núcleo, 28 interface), incluindo pagamento de R$ 300 + R$ 200 + R$ 500, confirmação, parcelas, repetição, falha de armazenamento e mesclagem de cópia com ID igual.
