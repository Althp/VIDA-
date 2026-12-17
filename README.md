# Vida+ — Finanças, Agenda, Tarefas e Assessor Pessoal

App completo em HTML/CSS/JS (mobile-first, em português) empacotado para iOS com Capacitor. Os dados ficam salvos apenas no aparelho (`localStorage`), com backup/exportação em JSON.

## Funcionalidades

- **Início**: saldo total, receitas/despesas do mês, insights automáticos, ações rápidas, próximos 7 dias (eventos, tarefas e contas fixas), metas e acesso ao assessor.
- **Finanças**: contas (corrente, dinheiro, poupança), transações (despesa, receita, transferência) com parcelamento (até 24x, com edição/exclusão da compra inteira e indicação "Parcela i/n"), busca e filtros, exportação CSV (com coluna Parcela), orçamentos por categoria, metas de economia com depósitos, contas fixas recorrentes e relatórios (rosca por categoria e evolução mensal).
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
- **Ajustes**: nome, tema (claro/escuro/automático), notificações, vibração (haptics), categorias personalizadas, dados de exemplo, exportar/importar backup e apagar tudo.

## Estrutura

```
www/                 app web (arquivos carregados pelo Capacitor e pelo Cloudflare Pages)
  index.html
  styles.css
  manifest.webmanifest
  sw.js              service worker (cache offline no navegador, cache vinculado à versão)
  _headers           cabeçalhos de segurança/cache para Cloudflare Pages
  js/core.js         utilitários, armazenamento, cálculos, UI base, notificações, backup automático
  js/finance.js      telas e formulários de finanças
  js/agenda.js       calendário e eventos
  js/tasks.js        tarefas
  js/home.js         tela inicial
  js/assistant.js    processamento de linguagem natural do assessor
  js/main.js         estado global, navegação, FAB, lembretes e atualização da PWA
  icons/             ícones gerados
assets/              ícones e splash para o Capacitor
tools/make-assets.ps1  gera ícones e splash
tools/serve.mjs        servidor local de preview sem dependências
tools/smoke-test.mjs   testes automatizados do núcleo, assessor, backup e versão
tools/ui-test.mjs      testes de interface com jsdom
.github/workflows/ci.yml   roda npm test em pushes e Pull Requests
.github/workflows/ios.yml  build do IPA sem assinatura (manual)
capacitor.config.json
ROADMAP.md           fases de publicação (Cloudflare Pages), atualização e proteção de dados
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

- `tools/smoke-test.mjs` (35 testes) — carrega todos os módulos em um contexto `vm` com `localStorage` simulado e valida lançamentos, parcelamento, eventos, tarefas, metas, orçamento, contas fixas, perguntas, CSV, desfazer, consistência de versão (app × `package.json` × `sw.js`), backup automático pré-migração, JSON corrompido, restauração e lembrete de backup.
- `tools/ui-test.mjs` (11 testes) — monta o `index.html` no jsdom e simula o uso real: onboarding, navegação nas abas, FAB, formulário de lançamento parcelado, transações, CSV, edição/exclusão, tarefa rápida, chat do assessor com desfazer, agenda, atalhos do início e Ajustes (versão, backup automático e procurar atualização).

Individualmente: `npm run test:smoke` e `npm run test:ui`. O GitHub Actions roda `npm test` em todo push na `main` e em Pull Requests (`.github/workflows/ci.yml`).

## Publicar no Cloudflare Pages (repositório privado)

O repositório pode ser **privado**: o Cloudflare Pages publica o site sem expor o código, e é grátis.

1. Crie um repositório **privado** no GitHub (ex.: `vida-plus`) e envie a branch `main` com `package-lock.json`.
2. Acesse https://dash.cloudflare.com → **Workers & Pages → Create → Pages → Connect to Git**.
3. Autorize o GitHub e selecione o repositório.
4. Configurações do projeto:
   - Project name: `vida-plus` (a URL fica `https://vida-plus.pages.dev`)
   - Production branch: `main`
   - Framework preset: **None**
   - Build command: *(deixe vazio)*
   - Build output directory: `www`
5. Clique em **Save and Deploy**. Cada push na `main` publica a produção; cada branch/PR aberto ganha uma URL de preview `https://<hash>.vida-plus.pages.dev`.
6. No iPhone, abra a URL no **Safari** → **Compartilhar → Adicionar à Tela de Início** para instalar como PWA.

### Atualização, backup e rollback

- **Nova versão**: mude `version` no `package.json`, `APP_VERSION` em `www/js/core.js` e `CACHE` em `www/sw.js` (`vidaplus-<versão>`). O `npm test` falha se ficarem diferentes.
- Quando o celular detectar o novo service worker, aparece o toast **Nova versão disponível** com o botão **Recarregar** (os dados não são afetados). Em **Ajustes → Procurar atualização** dá para forçar a checagem; a versão atual aparece no rodapé de Ajustes.
- **Backup automático**: antes de qualquer migração de schema ou importação, o app guarda o JSON anterior em `vidaplus.autobackup`, restaurável em **Ajustes → Restaurar backup automático**.
- **Lembrete de backup**: a Home mostra um aviso se você nunca exportou ou se passou de 7 dias desde o último backup; Ajustes mostra a data do último backup.
- **Rollback**: Cloudflare Pages → projeto → **Deployments** → escolha um deploy anterior → **Rollback** (ou `git revert` na `main`).
- Fluxo **PC ↔ celular**: exporte no celular → importe em `http://localhost:3000` (`npm run preview`) → edite no PC → exporte → importe no celular. Origens diferentes (`localhost`, `*.pages.dev`) têm dados separados.

## Gerar ícones e splash

```powershell
npm run assets
```

Cria os PNGs em `www/icons` e `assets` (usa `System.Drawing` do Windows).

## Gerar o IPA no GitHub Actions

O projeto não depende de Xcode local: o build acontece em um runner macOS.

1. Envie o projeto para o repositório (se ainda não fez):
   ```powershell
   git init
   git add .
   git commit -m "Vida+ app"
   git branch -M main
   git remote add origin https://github.com/SEU_USUARIO/SEU_REPO.git
   git push -u origin main
   ```
2. Abra **Actions** → **Build iOS IPA** → **Run workflow** (o workflow é manual, para não consumir minutos macOS do repo privado a cada push).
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
