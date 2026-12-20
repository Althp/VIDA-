# Preparação para distribuição V4 — VIDA+ 1.9.0

Data: 20/12/2026. Escopo: preparação da distribuição, sem publicação ou ativação de schema V5.

## Estado verificado
- Último commit publicado pelo workflow Pages: `ac2b8394abd6e0933540eb53f4b03ad874fce8b3` (1.8.5; job deploy bem-sucedido).
- Código 1.9.0 integrado na main em `305c16f1d2bc398e829d28b34630e8efe572f515` (PR #42); workflow pós-merge #50660078854: testes aprovados, deploy pulado.
- Mesmo schema V4 e chave de armazenamento `vidaplus.v2`; flag V5 false. Política preparada, distribuição desautorizada, comprovação física false. Nenhuma autorização de publicação real é inferida da aprovação de preparação.

## Ensaio isolado de compatibilidade
Executar em um clone com o commit publicado disponível no histórico: `node --test tools/v4-publication-preflight.mjs`. Todos os registros são gerados em memória por código da 1.8.5, sem arquivos pessoais, tokens, conexões Drive ou gravar no armazenamento real.
1. A 1.9.0 abre e salva a base V4 fictícia da 1.8.5 preservando dez coleções, valores em centavos, configurações, metadados, stamps, tombstones e backup original.
2. A 1.8.5 lê e salva o V4 atualizado e com registros adicionais da 1.9.0; não se trata de reversão de schema ou licença para reinstalar versões antigas em produção.
3. Mesclagem bidirecional sintética entre 1.8.5 e 1.9.0 preserva registros independentes, exclusões e valores financeiros; não demonstra concorrência Drive em rede real.
4. Bases corrompidas, V5 e versões futuras não são sobrescritas pelo código 1.9.0.
5. Worker 1.9.0 exige todos os assets, falha fechado em instalação incompleta, não força skipWaiting/clients.claim nem remove caches de outros apps no ensaio em memória. Não substitui o teste físico de atualização de PWA.

Resultado local: 5/5 pré-publicação; suíte padrão 306 casos. Os testes não são evidência de dados ou backups reais.

## Procedimento de futura publicação V4
1. Confirmar os gates físicos já definidos no plano controlado, espaço/retenção e backup verificado; registrar apenas evidências comprovadas, sem enviar dados reais ao GitHub.
2. Somente após aceite: PR separado de autorização de distribuição V4, CI verde, schema 4, ativação false; preencher a referência inequívoca de aprovação e evidências no release-policy. Não fabricar confirmação física.
3. Publicar a versão autorizada via Pages; conferir job de deploy, versão servida e cache. Dispositivos devem terminar sincronização e preservar rascunhos antes de reabrir; não limpar armazenamento.
4. Acompanhar erros e interrupções; interromper novos rollouts se falha crítica, preservar cópias e registrar o estado. Em eventual rollback, preferir correção/republicação controlada com versão de cache nova e compatibilidade V4 validada; regressar cegamente a cache/worker antigo pode reintroduzir problemas. Não substituir a base V4 por backup desatualizado nem perder lançamentos posteriores.
5. Ativação V5 exige PR, inventário/congelamento, backup verificado, conciliação, piloto e autorização próprios.

## Pendências não confirmadas
Safari/iPhone, PWA/offline/reconexão/atualização física e demais dispositivos, OAuth/Drive real, paridade física completa, capacidade e restauração de backup real. A autorização de preparação e o merge não eliminam esses gates. Nenhuma publicação ou migração é realizada nesta etapa.
