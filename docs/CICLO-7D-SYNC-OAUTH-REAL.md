# Ciclo 7D — P3/P4, candidato 1.8.12

## Estado
P3: sincronização manual e automática no shell da interface real V5, apenas na rota OAuth de homologação. P4: integração e homologação automatizada da interface e do protocolo OAuth/Drive **com HTTP/GIS simulados**. A autorização de uma conta Google e a escrita/leitura no Drive real ainda dependem de credencial web de homologação e autorização humana. Não se declara homologação externa completa.

Produção continua em schema 4, `V5_ACTIVATION_ENABLED=false`, sem merge, deploy, migração ou uso de dados reais. A rota antiga sem Drive continua isolada e não envia sua base ao Google.

## Execução isolada
1. Execute `npm run preview:cards` localmente, em computador de teste. O servidor escuta somente 127.0.0.1:8097 e serve lista específica de arquivos; não exponha o servidor de laboratório à internet.
2. Crie **outro projeto/cliente OAuth web de teste** no Google Cloud, habilite Drive API, configure usuários de teste e autorize a origem exata `http://127.0.0.1:8097`. Não use o Client ID produtivo, que é recusado. Não forneça segredo de cliente, senha, código ou token ao chat.
3. Abra `http://127.0.0.1:8097/tools/vida-v5-app-oauth.html`, informe Client ID e deixe pasta vazia para criar pasta marcada de homologação. Para outros navegadores, informe o mesmo ID da pasta e Client ID. Uma identidade aleatória estável é gravada apenas no namespace da pasta por navegador; o token fica em memória. Recarregue para desconectar/renovar.
4. Use somente dados fictícios. A semente V4 deve ser determinística para compartilhar ancestral entre navegadores (não carrega a base V4 produtiva ou o laboratório offline anterior).
5. Desde o candidato 1.8.13, em qualquer área integrada (Tarefas, Agenda, Finanças incluindo Cartões/Faturas, Assessor), acione sincronização manual e/ou opte pela automática a cada 60 segundos. Não há sincronização em segundo plano, com aba oculta, sem rede, durante uma revisão, formulário aberto ou rascunho ativo. O timer também aguarda o editor perder foco; o clique manual permite atualizar controles limpos inclusive no Safari. O timer não solicita autorização sozinho. Ao fechar a página, revogar/expirar token, falhar envio, detectar conflito ou limite, não se presume sucesso; estado anterior e backups permanecem. Retry manual após revisar; não há resolução automática.
6. Confirme criação, edição e exclusão em dois navegadores, divergência do mesmo registro, retenção, revogação/autorização expirada, recarregamento e perda de rede. A Central permite consultar retenção/extrair quarentena. A resolução especializada de conflitos permanece no laboratório integrado anterior/controlador; não escolher silenciosamente na interface real.

## Guardas
- Um lock de runtime e um adaptador assíncrono compartilhados com formulários, operações, backups e desfazer. Mesmo quando um upload falha depois do commit local protegido, a revisão da interface é atualizada a partir do envelope real.
- Drive só em pasta com nome e marca de homologação verificados antes das operações. Token válido e escopo drive.file. Requisições com timeout. Sem exclusão remota e sem reuso de pasta de produção.
- Último envio confirmado mostrado a partir do recibo/readback, não do clique; ciclos sem alterações não geram novos snapshots.
- Histórico de snapshots imutável, ancestral conhecido deve permanecer verificável; desaparecimento/bifurcação bloqueia envios. Quarentena resolvida continua referenciada no arquivo de retenção. Política 400 alerta/500 bloqueio, sem poda automática.
- Limitações do API Drive: não existe CAS global de todos os aparelhos; forks são detectados na observação seguinte. Não prometer sincronização ao vivo em segundo plano, nem consistência global instantânea.

## Evidências automatizadas
`npm test` (87 smoke, 28 interface, 110 testes Node = 225). Teste browser versionado `tools/vida-v5-actual-sync-browser-test.mjs` intercepta toda chamada GIS/Drive, confirma escopo, isolamento, convergência, ausência de duplicação sem alterações, ciclo de 60s, rascunhos, HTTP 401, expiração e quarentena. Testes em três tamanhos de viewport não substituem Safari no iPhone/tablet/PC físico. CI verde continua requisito antes de qualquer revisão.

**Gate restante:** OAuth e Drive reais com Client ID separado, homologação física, auditoria final/riscos de recuperação e aprovação específica para migração. Não realizar merge.

## Correção 1.8.13 — sincronização por área
O bloqueio categórico de Finanças e Assessor foi substituído pela inspeção do rascunho da área ativa, incluindo fechamento, entrada de tarefa, mensagem do Assessor e formulários/prévias de cartões e faturas. Os painéis especializados oferecem descarte explícito do rascunho. O controlador preserva lock, backup, readback, quarentena e namespace por pasta/aparelho; a navegação e a revisão não são interrompidas pela sincronização automática.

Validação local: 87 smoke + 28 interface + 112 Node = 227 aprovados, incluindo rota manual/automática nas quatro áreas e bloqueio de rascunhos. Roteiro E2E ampliado; Chromium indisponível no executor atual (binário ausente), portanto a execução E2E desta revisão e o teste em dispositivos físicos/Drive real permanecem pendentes. Homologação HTTPS isolada autorizada; produção V4 e PR em rascunho, sem merge.
