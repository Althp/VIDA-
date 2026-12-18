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

O formulário existente em `www/js/finance.js` tem uma rota assíncrona candidata
quando recebe explicitamente uma sessão V5 isolada. Antes de gravar, compara
a revisão integral da base que o formulário leu com o controlador; após
confirmação, atualiza a tela e o botão de desfazer. Falha ou revisão obsoleta
restaura o estado confirmado e não anuncia sucesso. A versão V4 conserva a
gravação síncrona. Esta rota ainda não é inicializada no app publicado; a
interface de teste injeta exclusivamente base sintética e armazenamento de
homologação. O formulário manual de pagamento de cartão também aguarda o
commit V5 da transferência antes de anunciar sucesso; duplicidade semelhante
continua exigindo confirmação. Mensagens do Assessor e os demais formulários
seguem bloqueados para V5. A entrada do chat publicado rejeita mensagens na
base candidata V5 antes de registrar qualquer ação, até o histórico e o
desfazer serem convertidos para o commit protegido.

### Rotas de produção ainda sem adaptação

| Módulo | Gravações que precisam passar pelo controlador V5 |
| --- | --- |
| Núcleo e Ajustes (`core.js`) | Importação, restauração, categorias, preferências, exclusão integral e backups. |
| Finanças (`finance.js`) | Contas, categorias, modelos, fechamentos, recorrências, metas e materialização automática. O formulário de transações já tem ponte candidata, sem inicialização em produção. |
| Assessor (`assistant.js`) | Mensagens, lançamentos em linguagem natural, desfazer, eventos, tarefas, regras e metas. O pagamento manual já tem ponte candidata, sem ativação em produção. |
| Agenda, Tarefas e inicialização (`agenda.js`, `tasks.js`, `main.js`) | Criação, edição, conclusão, lembretes e alterações ao iniciar o app. |
| Drive V4 (`sync.js`) | Mesclagem, recuperação e timer automático precisam despachar para o protocolo V5 sem escrever snapshots V4. |

Não é seguro transformar `saveDB()` em uma promessa e manter seus chamadores
atuais: várias telas interpretam seu retorno imediatamente como confirmação e
fecham formulários. Cada fluxo deve aguardar o commit assíncrono, restaurar o
estado em falha e provar que não anuncia sucesso prematuro. A migração real
permanece desligada até todas as rotas acima passarem por essa revisão.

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
