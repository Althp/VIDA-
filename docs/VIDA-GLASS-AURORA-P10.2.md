# VIDA+ Glass Aurora — P10.2 mobile

Base: P10.1 integrada no PR #45. Escopo visual para larguras inferiores a 768 px; tablet e PC continuam como próximos ciclos.

- Barra inferior Glass destacada, 6 destinos/ações em V4 (5 áreas + Drive), com o atalho de Drive abrindo o diálogo já existente sem trocar a área nem gravar a base.
- Margens e controles respeitam safe areas do iPhone, em retrato e paisagem; FAB na zona inferior, oculto por visibilidade quando não deve receber foco no Assessor. Cards empilhados, atalhos ajustados à largura e rótulos/valores longos com quebra quando necessária.
- Calendário sem colunas extras, alvos ampliados e modalidade de 7 dias preservada; em 320 px os dias são necessariamente mais estreitos do que 44 px, com altura mínima de 36 px. As faixas de filtros e contas mantêm rolagem horizontal intencional.
- Modais roláveis com cabeçalho de fechamento fixo, campos de duas colunas desdobrados em uma nos celulares menores, ações que quebram linha, alvos principais de 44 px. VisualViewport usado só quando há foco em campo editável, redução superior a 120 px e escala próxima de 1; restaura estilo ao fechar teclado, não substitui zoom. Navegação oculta durante teclado para liberar espaço.
- Nenhuma mudança no motor financeiro, schema, armazenamento, Drive, credenciais, backups, service worker, política de distribuição ou ativação V5. Tema e dimensões desktop anteriores mantidos; metadata de splash não alterada. O novo atalho é inserido exclusivamente no init V4 após a guarda de base protegida.

## Evidência de validação

- npm test: 93/93 smoke, 30/30 UI, 217/217 módulos; preflight V4 5/5 (345 no total).
- Novas verificações: abrir Drive de outra aba sem alteração da base, não duplicar o botão, viewport sintética de edição e retorno ao normal sem confundir pinça com teclado.
- Prévia privada HTTPS: [Aurora](https://vida-glass-aurora-p101.spicycypress4.chatgpt.site), dados fictícios, OAuth e acesso Drive desabilitados. Inspeção da home, tema escuro, agenda e abertura/fechamento do modal em navegador.
- Matriz opcional `tools/aurora-mobile-browser-test.mjs`: 320/375/390 px, paisagem 667 px, tablet 768 px, 5 áreas/2 temas, Drive e formulário. Executável Chromium local ausente; execução da matriz não concluída. Rodar somente contra prévia sintética local com browser disponível. O teste não substitui a validação de Safari/iOS físico: safe areas reais, teclado, rolagem, toque e PWA instalado ainda pendentes; não declarar WCAG integral ou aprovação física.
- Antes de qualquer distribuição, gerar versão/cache PWA novo pelo procedimento de release: o service worker 1.9.0 é cache-first e aparelhos instalados não recebem o CSS/JS novo apenas por merge. Não alterar cache nesta candidata isolada. Revisão visual e PR separado antes de integração. Sem merge, distribuição em produção ou migração V5.
