# Etapa 7D — protocolo Drive V5 em candidato isolado

O adaptador `www/js/drive-v5.mjs` recebe `fetch`, token OAuth em memória, pasta
de teste e ID do aparelho por injeção. Ele não obtém credenciais, não acessa o
Drive sozinho e não é importado pelo aplicativo publicado. `syncDrive` do
controlador V5 integra a mesma validação de cartões, faturas, Assessor,
lançamentos genéricos, backup e quarentena do candidato 7D.

O transporte cria **um novo arquivo imutável por envio e aparelho** na pasta
fornecida, com referência ao arquivo anterior do mesmo aparelho. A leitura
verifica integridade SHA-256, cadeia e bifurcações. Não altera os arquivos V4
nem usa atualização condicional fictícia de um arquivo compartilhado. O
controlador mescla os estados observados por ancestral local, bloqueia
conflitos semânticos e exige revisão de V4 desconhecido. Antes de publicar,
grava um backup local verificado; depois, lê de volta o arquivo enviado antes
de atualizar o horário de envio deste aparelho. Se outro aparelho publicar
durante essa janela, a próxima sincronização observará e mesclará sua cópia.
O horário local confirma apenas o próprio envio, **não** a convergência
instantânea de todos os aparelhos.
Quando nada mudou, o controlador confirma a leitura sem criar outro arquivo;
isso evita um novo snapshot a cada ciclo de sincronização automática.

`vida-v5-operations.mjs` centraliza prévias e confirmações de cartões,
faturas, Assessor, alterações genéricas, desfazer, importação V5 e recuperação.
As operações da interface sintética já atravessam essa fronteira. A rota de
sincronização automática exige que o chamador confirme elegibilidade e usa
o mesmo guard da sincronização manual; o agendador de produção ainda não foi
conectado.

A tela **Lançamentos** do laboratório permite criar, editar e excluir
movimentações fictícias, revisar a operação antes de gravar e desfazer a
última alteração somente se a revisão não mudou. Ela usa o mesmo controlador
persistente das faturas e bloqueia edições que violem vínculos financeiros.
Não substitui os formulários do aplicativo publicado, que ainda usam V4.

## Ainda necessário para conectar o app e homologar

1. Encaminhar todos os pontos reais de escrita do aplicativo V5 (incluindo
   formulários, importação, recuperação, desfazer, Assessor e sincronização
   automática) ao controlador assíncrono. O aplicativo V4 ainda usa `saveDB()`
   síncrono e permanece fora deste protocolo. O ambiente de homologação aceita
   transporte injetado para validar as operações, mas não usa OAuth real.
2. Preparar uma pasta de Drive exclusivamente de teste e um fluxo OAuth de
   homologação separado; não usar a pasta Vida+ de produção. Validar leitura,
   envio, paginação, autorização expirada e revisão de V4 nos aparelhos.
3. Definir retenção dos arquivos imutáveis antes de uso prolongado; remover
   arquivos antigos exige um protocolo de checkpoint que preserve a prova de
   ancestralidade e os backups. Atualmente **nenhum arquivo é apagado**.
4. Concluir validação visual/funcional em PC, tablet e iPhone, offline, e
   aprovar expressamente a promoção. `V5_ACTIVATION_ENABLED` continua falso.

Teste automatizado: `npm test` inclui simulação das respostas HTTP do Drive,
falha de rede, cadeia por aparelho, mesclagem de dois aparelhos e bloqueio
de V4 e edições simultâneas. Não substitui teste real OAuth/Drive.
