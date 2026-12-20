# Ciclo 7D — finanças reais no candidato isolado (1.8.9)

A interface real em `http://127.0.0.1:8097/tools/vida-v5-app.html` (`npm run preview:cards`) passa a expor Finanças, Agenda e Tarefas. Não utiliza dados reais, credenciais, rede externa, notificações ou service worker. O storage continua limitado a `vidaplus.homologacao.v5.actual-ui.`. A versão produtiva permanece schema 4 e o gate de ativação V5 continua falso.

## Implementação
- Formulário real de despesa, receita, transferência entre contas não crédito, criação parcelada, edição e exclusão de toda a compra, desfazer por recibo. O lote passa pelo mesmo planejador puro utilizado em V4, com validação, revisão, backup e commit V5. V4 mantém operação síncrona e os efeitos de interface após persistência.
- Contas não crédito, criação/exclusão de categorias, orçamento, metas e depósitos/resgates, modelos, recorrências e fechamento diário utilizam os comandos da fronteira assíncrona. Recorrências V5 usam IDs determinísticos e respeitam tombstones; o agendamento automático permanece desligado no shell.
- Resumo, filtros, transações, fechamento mensal e projeção de 30/90 dias usam os registros efetivamente confirmados. O modal apresenta valores anteriores e propostos, inclusive nos lotes e no undo. Revisões obsoletas, gravação concorrente e falha de backup não são tratadas como sucesso.
- A tela de Ajustes produtiva continua fora do candidato; o acesso a Categorias usa os mesmos formulários com uma lista restrita. As contas de crédito, pagamentos de cartão e associação de fatura não são liberados neste shell: dependem das operações específicas de cartões/faturas já implementadas no laboratório separado, para evitar fluxo genérico contornando a revisão.

## Evidências
- `npm test`: 87 núcleo + 28 interface + 99 V5 = 214 testes aprovados.
- Novos testes: prévia imutável com valores anteriores/posteriores e parcelas exatas, exclusão/desfazer do lote, falha de backup sem publicação de estado, bloqueio de transferência para a mesma conta e de exclusão de conta referenciada.
- Chromium headless 390×844, 768×1024 e 1440×900: conta criada, cancelamento de prévia, R$ 100 dividido em 33,34 + 33,33 + 33,33, edição sem alterar divisão, exclusão/undo, receita e transferência (saldo agregado preservado), categoria, orçamento, meta/depósito, modelo e seu uso, recorrência com ID determinístico, fechamento, projeção e recarga. Revisão 16, 16 backups, nenhuma chave fora do namespace, nenhum erro de página ou overflow. Tarefas/Agenda revalidadas nas mesmas dimensões.
- Teste de navegador reproduzível: execute o servidor local e `node tools/vida-v5-finance-browser-test.mjs` com Playwright Core/Chromium instalados separadamente. Opcionalmente informe `VIDA_PLAYWRIGHT_MODULE` (caminho do módulo), `VIDA_CHROMIUM_PATH` (binário) e `VIDA_CHROMIUM_ARGS` (array JSON de argumentos). Não são dependências do PWA nem do CI padrão.

## Gates pendentes
Integração real das operações de cartões/faturas e Assessor ao shell, importação/recuperação, preferências completas, sincronização automática e teste OAuth/Drive real em pasta separada. Ainda faltam Safari/iPhone, tablet e PC físicos. Nenhum merge, promoção ou migração de dados reais autorizados.
