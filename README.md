# Vida+ — Finanças, Agenda, Tarefas e Assessor Pessoal

Site (PWA): **https://althp.github.io/VIDA-/** — repo: `Althp/VIDA-` (público).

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
- **Ajustes**: nome, tema (claro/escuro/automático), notificações, vibração (haptics), categorias personalizadas, dados de exemplo, exportar/importar backup, **transferir dados (P2P)** com pareamento por QR ou código copiado e apagar tudo.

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
  js/sync.js         transferência direta entre aparelhos (WebRTC P2P, sem servidor)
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
.github/workflows/pages.yml  testa e publica www/ no GitHub Pages a cada push na main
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

- `tools/smoke-test.mjs` (39 testes) — carrega todos os módulos em um contexto `vm` com `localStorage` simulado e valida lançamentos, parcelamento, eventos, tarefas, metas, orçamento, contas fixas, perguntas, CSV (app e `export-csv.mjs`), desfazer, consistência de versão (app × `package.json` × `sw.js`), backup automático pré-migração, JSON corrompido, restauração, lembrete de backup e transferência P2P (com WebRTC simulado entre dois contextos, incluindo mesclagem bilateral, conflito e exclusão).
- `tools/ui-test.mjs` (12 testes) — monta o `index.html` no jsdom e simula o uso real: onboarding, navegação nas abas, FAB, formulário de lançamento parcelado, transações, CSV, edição/exclusão, tarefa rápida, chat do assessor com desfazer, agenda, atalhos do início, Ajustes (versão, backup automático e procurar atualização) e sheet de transferência P2P.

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

- **Nova versão**: `npm run bump -- minor` (ou `patch`, `major` ou `1.3.0`) atualiza `package.json`, `package-lock.json`, `APP_VERSION` em `www/js/core.js` e `CACHE` em `www/sw.js` (`vidaplus-<versão>`). Use `--dry-run` para só simular. O `npm test` falha se ficarem diferentes.
- Quando o celular detectar o novo service worker, aparece o toast **Nova versão disponível** com o botão **Recarregar** (os dados não são afetados). Em **Ajustes → Procurar atualização** dá para forçar a checagem; a versão atual aparece no rodapé de Ajustes.
- **Backup automático**: antes de qualquer migração de schema ou importação, o app guarda o JSON anterior em `vidaplus.autobackup`, restaurável em **Ajustes → Restaurar backup automático**.
- **Lembrete de backup**: a Home mostra um aviso se você nunca exportou ou se passou de 7 dias desde o último backup; Ajustes mostra a data do último backup.
- **Exportar CSV no PC**: `npm run csv -- caminho\backup.json` (ou `npm run csv -- -` lendo da entrada padrão) gera `vidaplus-lancamentos-AAAA-MM-DD.csv` com o mesmo formato do app; opcionalmente passe o arquivo de saída como segundo argumento.
- **Rollback**: `git revert <commit>` + push na `main` (o Pages republica automaticamente o commit anterior).
- Fluxo **PC ↔ celular**: exporte no celular → importe em `http://localhost:3000` (`npm run preview`) → edite no PC → exporte → importe no celular. Origens diferentes (`localhost`, `SEU_USUARIO.github.io`) têm dados separados.

## Sincronizar entre aparelhos (P2P, sem servidor)

O PC e o celular podem mesclar os dados em uma única sessão WebRTC direta pela rede local. Cada aparelho envia seu estado e recebe o estado do outro; alterações são mescladas por registro, a versão com carimbo mais recente prevalece e exclusões são propagadas. Antes de aplicar a mesclagem, cada aparelho guarda seu estado atual em `vidaplus.autobackup`.

1. Mantenha o Vida+ aberto nos dois aparelhos, na mesma rede Wi-Fi e atualizado para a mesma versão.
2. Em um aparelho, abra **Ajustes → Transferir dados (P2P) → Começar neste aparelho → Conectar aparelhos** e mostre o QR de conexão.
3. No outro aparelho, abra **Escanear conexão**, leia o primeiro QR e toque em **Conectar e mostrar resposta**.
4. Leia o QR de resposta no primeiro aparelho. A conexão então sincroniza as alterações dos dois lados; não é necessário encerrar para o outro aparelho enviar.

O pareamento ainda usa dois QR codes porque a conexão direta precisa trocar uma oferta e uma resposta. Depois dessa etapa, os dados seguem nos dois sentidos pela mesma conexão. Se a câmera não funcionar, copie e cole os códigos manualmente. O WebRTC usa `iceServers: []`: não há servidor de sinalização, STUN/TURN ou backend recebendo os dados.

**Dados antigos e relógio:** registros sem carimbo de edição não têm como provar qual cópia foi alterada por último. Se os dois aparelhos tiverem versões diferentes do mesmo registro antes da primeira sincronização, o app aplica um desempate determinístico; confira esses registros na primeira mesclagem. Depois que os carimbos passam a existir, vence o horário de edição mais recente segundo o relógio do aparelho; mantenha data e hora corretas nos dois. Apagar um registro cria uma marca de exclusão sincronizada, evitando que uma cópia antiga o restaure.

A câmera exige permissão do navegador e conexão HTTPS. A conexão P2P depende de os aparelhos conseguirem se alcançar na mesma LAN; algumas redes Wi-Fi isolam os dispositivos. O app precisa permanecer aberto durante a sincronização, e não há sincronização em segundo plano no iOS.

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

