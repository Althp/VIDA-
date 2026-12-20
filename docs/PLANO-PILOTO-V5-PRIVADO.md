# Piloto privado V5: checkpoint anterior à ativação

## Procedimento técnico

1. Inventariar todas as réplicas V1–V4 originais, sem editar ou remover arquivos.
2. Fazer cópias independentes em pasta privada; verificar permissões, IDs e leitura integral byte a byte, com SHA-256.
3. Reconciliar as réplicas com o motor V4 confiável, em memória. Conferir a completude da reconciliação separadamente.
4. Ensaiar migração e reversão, preservando inventário, valores financeiros e a base V4 reconciliada. Gerar checkpoint privado, em terceira pasta isolada, nunca no namespace de sincronização.
5. Reobservar a origem e backups; abortar se faltar arquivo, mudar conteúdo, aparecer réplica ou o candidato divergir. Reobservar a origem após o ensaio.

O módulo `v5-pilot-checkpoint.mjs` implementa as verificações de checkpoint. O chamador precisa fornecer observações completas, ordenação estável, bytes UTF-8 válidos, confirmar permissões e usar o reconciliador V4. O resultado não é uma base operacional nem autorização de publicação. Somente dados fictícios são usados no CI; jamais incluir dados, IDs de pastas, hashes privados ou credenciais neste repositório público.

## Gate de produção

O checkpoint detecta diferenças entre leituras; não é lock global, não atesta ausência de aparelhos offline e não revoga tokens de versões antigas. A V4 segue ativa. Antes de qualquer transição: distribuir a ponte V4 compatível após autorização de distribuição, estabelecer isolamento efetivo contra clientes legados (novo namespace e controle de escritores), validar a ponte no shell produtivo, reobservar e reconciliar as fontes, preservar backups, validar recuperação e obter autorização específica de ativação. Não converter testes físicos pendentes em aprovados.

## Isolamento de escritores legados — ensaio do transporte

O novo `v5-namespace-guard.mjs` fixa um quarto destino independente, diferente da origem, backup e piloto. Exige ID explícito, nome reservado diferente de `Vida+`, marcador de ambiente, hash canônico do checkpoint fixado, pasta exclusiva do proprietário e inventário integral sem arquivos estranhos. A origem é exclusivamente observada: qualquer réplica nova, removida, modificada ou ilegível bloqueia a operação. A primeira gravação deve ser exatamente o candidato verificado; o histórico imutável precisa manter raiz ancorada nesse candidato. Antes e depois de envio, o isolamento é checado; se uma alteração ocorrer após o envio, os bytes enviados são preservados e o transporte entra em quarentena, sem retry automático. O motor V5 foi exercitado com o adaptador HTTP simulado, incluindo edição local preservada após detecção de alteração V4.

Limites: o adaptador é explicitamente de simulação e não integra o shell produtivo. O nome, ID e marcador não revogam permissões ou tokens. A ausência de mudanças entre leituras não é atestação de ausência de escritores offline. A origem V4 nunca é modificada por este módulo; uma alteração posterior requer novo inventário, reconciliação e análise antes de criar novo checkpoint. Nenhuma pasta operacional V5 foi criada ou ativada nesta etapa. Próximo gate: preparar inicialização produtiva explícita, credencial/escopo separado, registro durável de destino e quarentena, e estratégia de reconciliação V4 posterior, mantendo V4 como padrão e distribuição bloqueada.
