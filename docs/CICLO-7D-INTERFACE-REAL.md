# Ciclo 7D — interface operacional real em homologação (proposta 1.8.8)

## Escopo realizado

- `npm run preview:cards` e acesso local a `http://127.0.0.1:8097/tools/vida-v5-app.html`.
- O servidor gera a página a partir de `www/index.html` e utiliza os scripts reais de Tarefas e Agenda. Não é uma segunda implementação de formulários.
- Criação rápida/completa, edição, conclusão/reabertura e exclusão de tarefas, mais criação, edição e exclusão de eventos, usam a fronteira de comandos V5 em modo assíncrono. Desfazer de criação e conclusão de tarefas usa recibo vinculado à revisão original. Em V4 os callbacks continuam síncronos.
- Revisão explícita, modal bloqueado até a confirmação terminar, prevenção de duplo envio, bloqueio de revisão desatualizada, backup verificado antes da gravação e atualização da visão somente após retorno do controlador.
- Base fictícia própria sob `vidaplus.homologacao.v5.actual-ui.`, sem acesso ao armazenamento V4, sem OAuth, rede externa, notificações, timer, service worker ou módulos não portados. A flag só funciona na rota loopback de homologação; não está no HTML produtivo. Web Locks obrigatório (falha fechada).
- Sem alteração da versão de schema produtivo (4), ativação V5 desabilitada. Nenhuma cópia de dados reais foi utilizada.

## Evidências

- `npm test`: 87 núcleo + 28 interface + 96 V5 = 211 aprovados.
- Testes adicionais: cancelamento sem persistência, publicação somente após commit, undo por recibo, revisão obsoleta, duplicidade concorrente, isolamento de chaves.
- Chromium headless, 390×844, 768×1024 e 1440×900: tarefa rápida, cancelamento, edição, conclusão/desfazer, evento criado/editado, recarga, exclusões; revisão final 9 e 9 backups em cada contexto, apenas chaves da homologação e sem overflow/erros de página.
- Emulação não comprova Safari/iOS ou hardware físico.

## Gates pendentes

Formulários reais de Finanças e demais módulos, Assessor integral, importação/recuperação no mesmo shell e sincronização automática no mesmo controlador. OAuth e Drive reais em pasta apartada, testes físicos iPhone/tablet/PC, revisão e aprovação do proprietário continuam bloqueando promoção/migração. O laboratório anterior permanece disponível. Não mesclar nem ativar V5.

## Auditoria de paridade 1.8.16
Comparação dos caminhos de interface V4 com o shell V5 e os controladores de 7D. A versão V4 continua schema 4; o boot V5 segue restrito à homologação fictícia.

| Área V4 | Candidato V5 / evidência |
|---|---|
| Início, atalhos, ordem e visibilidade de cartões | Reativados usando a interface original; preferências locais na chave isolada de aparelho/pasta. Ações de backup/sync redirecionadas à Central/Drive de teste. |
| Busca global | Reativada usando os registros da base corrente; ordenação por prazo de tarefa e rótulo de prioridade média corrigidos. |
| FAB | Menu V4 completo, incluindo pagamento quando existe cartão; comandos já protegidos pela fronteira de revisão. |
| Ajustes | Nome, tema, preferência de lembrete e vibração passam pela revisão/backup; cancelamento não grava. Categorias e Central disponíveis. |
| Finanças, lançamentos, contas, orçamento, metas, fechamento diário/mensal, projeção, modelos, recorrências e CSV | Reuso da interface existente; recorrências pendentes no mês podem ser revistas em lote com IDs determinísticos e respeito a tombstones. Sem lançamento financeiro automático silencioso. |
| Cartões, faturas e Assessor | Fluxos específicos V5 preservados e regressão de motor/controlador executada; não há regressão intencional para pagamento genérico. |
| Agenda e tarefas | Formulários e revisão preservados; lembretes opt-in em primeiro plano, deduplicados por sessão, sem gravar marca de notificação compartilhada. |
| Drive, backup, restauração | Central e sincronização isoladas; último envio atualizado também na Home. Sem poda ou substituição total de dados. |
| Navegação | Bloqueio da troca de área/seção quando houver rascunho inline protegido, além do gate de sincronização existente. |
| Notificações nativas / vibração física / PWA offline | Preferências preservadas, mas execução nativa e service worker não habilitados no candidato HTTPS; falta comprovar comportamento físico. |
| Redefinir / dados de exemplo / importação integral | Deliberadamente não habilitados; recuperação seletiva e ensaio offline verificado continuam como alternativas. Nenhum dado produtivo lido ou alterado. |

Evidência: 87 smoke + 28 interface V4 + 137 Node (inclui 5 novos cenários DOM V5 com runtime real) = 252. Scripts Playwright adaptados para navegação inicial e FAB; execução física/Chromium não comprovada. Paridade de fluxos críticos não significa equivalência completa das plataformas. Não promover, mesclar ou ativar antes dos gates restantes.

## 1.8.17 — PWA e operação offline
- Manifest e worker exclusivos da origem HTTPS de homologação. O empacotador `node tools/build-v5-pwa.mjs <dist>` gera hashes SHA-256 de todos os recursos allowlist. Instalação só conclui com todos os bytes verificados, sem fallback para HTML em scripts, sem cache de API/OAuth, sem limpar caches alheios. Atualizações esperam fechamento de todas as janelas; não usam skipWaiting/clients.claim/reload automático.
- Primeiro acesso requer conexão, autorização e verificação da pasta de teste. Só pasta previamente verificada com base V5 persistida pode ser reaberta explicitamente em modo local; não cria outra base offline e não guarda o token. Reconexão exige autorização na mesma pasta/identidade. A operação offline usa o mesmo runtime, Web Locks, backup, revisão e comandos.
- Com rede de volta, o agendamento opt-in pode disparar somente com token válido, página visível, sem rascunho/revisão, sem operação concorrente e sem pausa por conflito/erro. Não há envio automático em segundo plano nem login silencioso.
- Rascunhos de campos identificados nos formulários são copiados para diário local isolado, com revisão/contexto; recuperação manual por consulta, sem reaplicar comandos automáticos. Exclui arquivos, buscas e credenciais. Limite 30 cópias/256 mil caracteres, sem descarte automático; falha de espaço é informada. Cópias de operações concluídas devem ser descartadas explicitamente.
- 87 smoke + 28 interface + 143 Node = 258, incluindo cache simulado, identidade local, recuperação de campos, limites e commit offline real do runtime. Não comprova instalação nativa, suspensão/retomada do Safari/iOS, comportamento do provedor de hospedagem, Google Drive real, notificações nativas ou vibração. A primeira abertura offline exige preparação online e navegador com Web Locks/service worker. Dados fictícios somente. V4 produtivo e flag de ativação preservados.
