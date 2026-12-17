# Roadmap — Vida+ como app web (PWA) com edição segura pelo PC

Objetivo: publicar o Vida+ como site estático (PWA instalável no celular) a partir do repositório `Althp/VIDA-` (público), usando **GitHub Pages** para deploy (com Cloudflare Pages como alternativa documentada), mantendo os dados 100% locais no aparelho e permitindo alterações feitas no PC de forma segura — sem derrubar o app no celular, sem perder dados e com possibilidade de voltar atrás.

## Base do rascunho local (proposta 1.3.0; ainda não publicada)

- App estático em `www/` (HTML, CSS e 8 scripts do app e 2 bibliotecas locais), sem backend e sem build obrigatório.
- Dados no `localStorage` do aparelho (chave `vidaplus.v2`, schema `version: 2`), com backup automático pré-migração em `vidaplus.autobackup`.
- PWA: `manifest.webmanifest` com caminhos relativos, ícones e `sw.js` (network-first, cache `vidaplus-1.3.0`).
- Transferência P2P entre aparelhos na mesma Wi-Fi (WebRTC DataChannel, sem servidor) em **Ajustes → Transferir dados (P2P)**, com confirmação e backup automático no destinatário.
- Qualidade: `npm test` roda `tools/smoke-test.mjs` (38 testes) e `tools/ui-test.mjs` (12 testes com jsdom; inclui consistência de versão).
- Preview local sem dependências: `npm run preview` (`tools/serve.mjs`, porta 3000).
- CI/Deploy: `.github/workflows/ci.yml` roda `npm ci` + `npm test` em Pull Requests; `.github/workflows/pages.yml` testa e publica `www/` no GitHub Pages a cada push na `main` (URL: `https://althp.github.io/VIDA-/`).
- Repositório: `https://github.com/Althp/VIDA-` (público; o código é visível, os dados pessoais do app permanecem no armazenamento local do aparelho).
- Headers de segurança/cache para Cloudflare Pages em `www/_headers` (ignorado pelo GitHub Pages; útil se migrar para Cloudflare).
- iOS: workflow `.github/workflows/ios.yml` agora só roda manualmente (`workflow_dispatch`), para não gastar minutos macOS a cada push.

## Princípios

1. **`main` é produção.** Nada é editado direto na `main`; toda mudança entra por branch + Pull Request.
2. **Sem teste verde, sem deploy.** O CI roda `npm test` em todo PR.
3. **Dados primeiro.** Toda alteração de código deve preservar os dados já salvos no celular (schema versionado + backup antes de migrar).
4. **Publicação é reversível.** Rollback = reverter commit na `main` ou usar "Manage deployments → Rollback" no Cloudflare Pages.
5. **Local por padrão.** Nenhum dado vai para servidor externo; a transferência P2P (opcional, iniciada pelo usuário) manda direto para o outro aparelho na mesma rede; o repositório público não deve conter segredos nem dados pessoais.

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

Critério de aceite: site acessível em HTTPS, instalável, funcionando offline após a primeira visita, com deploy automático a cada push na `main`.

Observações:
- **Repositório público**: qualquer pessoa pode ver o código e o histórico. GitHub Pages está disponível para repositórios públicos no plano gratuito. Os dados cadastrados ficam localmente no aparelho, mas não publique dados pessoais em commits, issues ou no código.
- O GitHub Pages **não** aplica `www/_headers` e não tem preview por branch/PR nem rollback com 1 clique (rollback = `git revert` + push).
- Alternativa de hospedagem: **Cloudflare Pages** conectado ao mesmo repositório: Workers & Pages → Create → Pages → Connect to Git → framework None, build vazio, output `www`. Gera URL `https://<projeto>.pages.dev`, preview por branch/PR, rollback pela lista de deployments e aplica `www/_headers`. Se migrar para lá, trocar de URL = origem nova (exportar/importar dados).
- `https://althp.github.io/VIDA-/`, `https://<projeto>.pages.dev` e domínio próprio são origens diferentes: os dados do `localStorage` não são compartilhados (exportar/importar antes de trocar de URL).

### Fase 3 — Atualizações confiáveis da PWA

Problema: PWA instalada no celular pode continuar rodando o JS antigo em cache.

- [x] Versão do app visível em Ajustes (`APP_VERSION = '1.3.0'` em `www/js/core.js`), sincronizada com `package.json` e com o cache do `sw.js` — validado por teste automático.
- [x] Nome do cache do `sw.js` vinculado à versão (`vidaplus-1.3.0`).
- [x] Aviso de atualização: ao detectar novo service worker (`updatefound` / `controllerchange`), mostrar toast "Nova versão disponível" com botão **Recarregar** (evita reload no meio de um lançamento).
- [x] Checagem de update ao voltar para o app (`visibilitychange`) e botão manual **Procurar atualização** em Ajustes (mostra "Você está na versão mais recente" ou avisa que atualização automática só existe no navegador/PWA).
- [x] Teste real: `1.1.1` publicada; o celular exibiu **Nova versão disponível → Recarregar** e atualizou.

Critério de aceite: após novo deploy, a PWA no iPhone oferece atualização e os dados permanecem intactos.

Fluxo ao lançar uma versão: `npm run bump -- minor` (ou `patch`/`major`/`X.Y.Z`) atualiza `package.json`, `package-lock.json`, `APP_VERSION` em `www/js/core.js` e `CACHE` em `www/sw.js` (ex.: `vidaplus-1.3.0`). O teste de consistência falha se esquecer algum.

### Fase 4 — Proteção de dados e edição pelo PC

- [x] **Backup automático pré-migração**: `loadDB()` salva uma cópia bruta do JSON anterior em `vidaplus.autobackup` quando detecta schema antigo, antes de normalizar; `importDBText` também guarda o estado atual antes de substituir; JSON inválido é preservado em `vidaplus.corrupt`.
- [x] Ajustes → **Restaurar backup automático** (quando existir, com confirmação), **Exportar backup** e dica com a data do último backup.
- [x] Lembrete de backup: `meta.lastBackupAt` marcado ao copiar/baixar o JSON; aviso discreto na Home e dica em Ajustes se nunca exportou ou se passou de 7 dias (`backupStale()`).
- [x] Schema versionado: testes cobrem migração v1 → v2 (mantém transações, completa padrões) e preservação do JSON corrompido.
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

### Fase 7 — Transferência direta entre aparelhos (P2P, sem servidor)

Objetivo: levar os dados de um navegador para outro (celular ↔ PC) sem backend, sem STUN/TURN e sem nuvem — WebRTC DataChannel com `iceServers: []`, pareamento manual.

- [x] `www/js/sync.js`: oferta/resposta codificadas em texto (`VIDA-SYNC1:O:` / `A:`, base64), cópia e cola entre os aparelhos (sem servidor de sinalização).
- [x] Transferência do backup inteiro em blocos (8.000 caracteres, controle de `bufferedAmount`), com resumo antes de aceitar.
- [x] Confirmação no destinatário: **Aceitar e importar** ou **Recusar**; o estado atual do destinatário vai para `vidaplus.autobackup` antes de substituir; JSON inválido é recusado sem alterar dados.
- [x] Entrada em **Ajustes → Transferir dados (P2P)**, com modos **Enviar daqui** e **Receber aqui**, status de progresso e aviso amigável quando o navegador não suporta WebRTC.
- [x] Testes: paridade/fumaça com `RTCPeerConnection` simulado (dois contextos `vm`, envio + importação + backup automático) e de interface (sheet e troca de modo).
- [x] QR code para pareamento: geração local dos códigos de envio/resposta e leitura pela câmera; bibliotecas ficam no repositório e no cache offline. Teste manual desta nova função ainda pendente.
- [ ] Merge por item / sincronização contínua (hoje é snapshot: quem envia substitui os dados do destinatário; use Enviar do aparelho mais atualizado).
- [ ] Fora da LAN (celular no 4G): exigiria STUN/TURN (servidores externos) — fora do princípio "sem servidor externo"; usar Exportar/Importar por arquivo.

Limitações: os dois aparelhos precisam estar na **mesma rede Wi-Fi**, com o app aberto; no iOS a PWA é suspensa em segundo plano (sem sync em background); o pareamento pode usar QR (câmera autorizada) ou copiar/colar como alternativa. Nenhum dado vai para servidor externo: o tráfego é direto entre os navegadores.

## Limitações conhecidas da PWA (iOS)

- Sem lembretes em segundo plano nem notificações agendadas confiáveis no iOS para PWA (isso funciona no IPA com `@capacitor/local-notifications`; o lembrete web só aparece com o app aberto).
- "Limpar dados do site" no Safari apaga o `localStorage` do app: por isso backups exportados periodicamente.
- Haptics nativos (vibração) só no IPA; na PWA vale `navigator.vibrate` quando suportado (iOS não suporta).
- Cada origem (`localhost`, `althp.github.io`, `*.pages.dev`, domínio próprio) tem armazenamento próprio e isolado.

## Ordem recomendada de execução

1. Fase 1 (repo público + CI) e Fase 2 (GitHub Pages) — colocam o app no ar como PWA.
2. Fase 3 (atualização confiável) e Fase 4 (backup/migração) — implementadas; o usuário confirmou a instalação, o uso offline e a persistência no iPhone. Documentar o fluxo PC continua como ponto de atenção.
3. Fase 5 (preview por PR + rollback) — consolida a edição segura no PC.
4. Fase 6 — melhorias conforme necessidade (domínio próprio é o único item restante; resto concluído).
5. Fase 7 — transferência P2P LAN implementada (1.3.0); QR de pareamento preparado no rascunho 1.3.0; próximos opcionais: merge por item e sync contínuo.
