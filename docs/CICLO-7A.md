# VIDA+ 1.9.0 — Ciclo 7A: fundação V5 (proposta, sem ativação)

Base: 1.8.2 e planejamento aprovado no PR #34. O release operacional continua 1.8.2 / schema 4. Este PR não promove o schema, não altera registros financeiros, não acessa Drive real e não cria UI de cartões ou faturas.

## Entregáveis
- `www/js/schema-v5.mjs`: leitor estrito V4/V5, contratos das sete coleções e tombstones, IDs estáveis, validação de referências e centavos; transformação aditiva sem modificar campos originais, inventário por data/conta/categoria/tipo, comparação canônica e SHA-256 do JSON bruto.
- Prévia apenas em memória, perfis exclusivamente de contas credit explicitamente confirmadas, nenhuma fatura/termo/alocação inferida. Registros legados inconsistentes bloqueiam a migração em vez de serem corrigidos por suposição.
- Adaptador de commit exercitado em armazenamento sintético: gate falso por padrão, exige confirmação de dispositivos atualizados, sync V4, exportação privada e operação exclusiva fornecida pelo chamador. Backup bruto identificado por hash, comparação antes/depois, releitura do backup, escrita única e verificação. Em falha restaura somente se o conteúdo gravado ainda for exatamente o candidato; caso não seja possível ler/restaurar, mantém backup verificado e falha sem declarar sucesso.
- Classificação de snapshots: V4 comprovadamente byte-idêntico, por ID do arquivo reconciliado e SHA-256, pode ser ignorado. Qualquer diferença (mesmo metadados) é quarentena conservadora. Prévia de adições/edições/exclusões explícitas; ausência de ID não equivale a exclusão. V5 divergente nas coleções de cartões não usa LWW e exige revisão; mesmo V5 compatível precisa revisão do ledger antes de upload.
- Recuperação: preparação de exportação integral V5 e V4 pré-migração vinculada ao digest; não executa downgrade nem sobrescreve nenhum arquivo. Posicionamento do backup é exclusivo, não substitui backups anteriores.
- Bloqueio adicional no cliente V4: não inicia requisições Drive se a base em memória é de schema futuro, inclusive quando falta snapshot local.

## Limites e gates obrigatórios
O módulo está isolado: não importado pelo HTML, service worker, core ou sync de produção. O teste usa injeção de storage, crypto e operação exclusiva, com gate true apenas no ambiente sintético. Não há caminho de ativação real, inclusive por sincronização automática/importação. O V4 continua rejeitando dados de schema superior; snapshots V3/V4 existentes seguem o protocolo atual.

A próxima integração deverá conectar o adaptador a bloqueios efetivos de save/Drive entre abas, fluxos de importação/restauração/exportação/backup, merge V5 com resolução semântica, revisão de conflitos/quarentena na Central de segurança, promoção explícita e testes de falha integrados. O parâmetro de confirmação não prova que todos os dispositivos foram atualizados. Não há como garantir que um cliente 1.8.2 offline não envie posteriormente um V4 alterado; não ativar até atualizar os aparelhos e reconciliar todos os snapshots. Quarentena aqui é decisão/preview em memória, não persistência de conflitos em produção.

Contratos ainda não constituem motor de faturas: revisão de fechamento/reabertura, ciclos/datas, soma de limite, reconciliação e proteção de todas as rotas genéricas ficam em 7B/7C; testes físicos e OAuth real com dados fictícios/cópia ficam no gate 7D. Nenhum dado real foi usado.

## Validação
Execute `npm test` (núcleo, UI e suíte `node --test tools/schema-v5-test.mjs`) ou `npm run test:schema-v5`. Somente dados sintéticos. Não avançar para ativação em produção pelo resultado isolado desta suíte; exigir revisão e CI, integração funcional, homologação física, backup e nova autorização do proprietário.
