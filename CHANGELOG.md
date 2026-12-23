# Changelog

## 1.10.19 — Indicadores personalizáveis, atalhos no PC e contas avulsas (candidata V4)

- **P26.5** Início: indicadores financeiros personalizáveis (saldo, resultado do mês, orçamento restante, metas, compromissos até 7 dias e taxa de economia) exibidos dentro dos cartões de saldo e de indicadores existentes. Até 4 indicadores por dispositivo em chave local separada (`vidaplus.home.indicators.v1`), com fallback seguro; nenhuma alteração em lançamentos, saldos ou backups.
- **P26.6** Atalhos de teclado no PC (1–5 para áreas, N para novo registro, `/` ou Ctrl/⌘ K para busca, Ctrl/⌘ N, Ctrl/⌘ S, E/I/B em Finanças, C no Início e `?` para a lista de atalhos). Respeitam digitação, campos editáveis, diálogos abertos, rascunhos, modo protegido, repetição, composição e modificadores; ajuda acessível com foco contido.
- **P25.3** Contas avulsas a pagar e receber em coleção própria e sincronizada (`bills`), separadas de lançamentos efetivos: criar, editar, baixar, reabrir, cancelar e excluir sem gerar transações nem alterar saldos, relatórios ou projeções. Seção “Contas avulsas” em Finanças › Mais; conta vinculada protegida contra exclusão.
- Schema V4 preservado, dados existentes intactos, sincronização e recuperação atualizadas, V5 desativado; distribuição condicionada ao CI e autorização específica.

## 1.10.18 — Rascunhos automáticos locais (candidata V4)

- O formulário de novo lançamento salva automaticamente os campos digitados em chave local separada (`vidaplus.transaction-draft.v1`), fora da base financeira, dos backups e da sincronização; nenhuma movimentação é gravada.
- Ao reabrir o formulário, oferece recuperar ou descartar o rascunho. A recuperação restaura tipo, valor, parcelas, conta, categoria, data e descrição, revalidando referências atuais e ignorando contas, categorias ou datas removidas/inválidas.
- O rascunho é limpo apenas após gravação confirmada, descarte explícito ou envio para revisão de pagamento de cartão; falha de gravação preserva o formulário e o rascunho para nova tentativa. Edição, duplicação e modelos não consomem nem sobrescrevem o rascunho.
- Correção de layout no formulário de meta: valor da meta deixa de gerar rolagem horizontal em telas de 320 a 390 px e de exibir seta de seleção indevida.
- V4 preservado, V5 desativado; distribuição condicionada a CI e autorização específica.

## 1.10.17 — Estornos e reembolsos vinculados (candidata V4)

- Um crédito integral ou parcial por despesa simples efetiva, na mesma conta não crédito, com vínculo opcional V4 e ID determinístico. Limite da despesa original, data efetiva e confirmação explícita.
- Histórico original preservado; devolução registrada como receita, destacada na inteligência sem dupla redução da despesa. Edição do original protegida enquanto o vínculo existir. Correção ou exclusão do crédito em formulário próprio.
- Diagnóstico de vínculos inconsistentes, proteção contra duplicação/edição em lote e testes de merge V4. Cartão, parcelas, recorrências e múltiplas devoluções ficam fora do primeiro escopo.
- V4 preservado, V5 desativado, distribuição bloqueada até CI e autorização.

## 1.10.16 — Parcelas futuras e comparação de períodos (candidata V4)

- Painel de parcelas futuras em Projeção, totais por mês/conta e detalhes paginados; despesas, receitas, compras em cartão e demais contas separados. Não infere pagamentos ou vencimentos de fatura e não cria lançamentos.
- Comparação personalizada de períodos de igual duração (1 a 366 dias), sem sobreposição, com os filtros do painel e transferências neutras.
- Schema V4 preservado, V5 inativo e distribuição bloqueada até CI e autorização específica.

## 1.10.15 — Reclassificação revisável e inteligência financeira (candidata V4)

- Sugestões de categoria baseadas em histórico anterior da mesma descrição normalizada, conta e tipo, com pelo menos três datas distintas e categoria unânime nos últimos 180 dias. Seleção individual, apenas categoria alterada, confirmação atômica.
- Primeira data projetada de caixa negativo dentro de 30 dias, distinta do saldo mínimo.
- Análises expansíveis de gastos por dia da semana e maiores grupos por descrição normalizada, respeitando os filtros.
- V4 preservado, V5 desativado, distribuição bloqueada até CI e autorização.

## 1.10.14 — Edição em lote de transações (candidata V4)

- Saldo diário opcional no extrato: mostrar/ocultar com preferência persistida localmente, sem alterar outros saldos ou conferências.
- Seleção explícita de até 100 lançamentos simples nos filtros atuais; alterar conta, categoria e data em uma única operação atômica.
- Prévia individual das alterações, confirmação explícita, proteção contra alterações concorrentes e falha de gravação.
- Parcelas, recorrências, transferências, cartões e registros inválidos não são modificados; valores, descrições e IDs permanecem intactos.
- Schema V4 preservado, V5 desativado e publicação condicionada a CI e autorização específica.

## 1.10.13 — Conferências por frequência (candidata V4)

- Frequência diária, semanal, mensal ou manual por conta, com dia configurável e preferências locais; sem fechamento automático.
- Filtros todas, pendentes previstas, registradas, divergentes e fora da programação; preservam campos preenchidos ao alternar.
- Histórico por mês e conta, com saldo registrado, calculado atual e diferença; registros de contas removidas continuam visíveis quando existentes.
- Schema V4 inalterado, V5 inativo, publicação condicionada a CI e autorização.

## 1.10.12 — Navegação financeira compacta (candidata V4)

- Resumo, Transações, Recorrências e Fechamentos permanecem em acesso direto; Mais reúne Planejamento (Orçamentos, Metas, Projeção), Análise (Inteligência, Revisão) e Ajustes.
- Seção secundária ativa continua identificada na navegação; menu acessível por teclado/toque, rótulos compactos em telas estreitas e atalhos existentes preservados.
- Nenhuma funcionalidade ou registro removido. Schema V4 mantido e migração V5 desativada. Publicação exige validação e autorização específicas.

## 1.10.11 — Fechamento seletivo e filtros salvos (candidata V4)

- Fechamento por conta: informe somente os saldos desejados; vazio preserva o registro anterior, zero explícito é legítimo e saldos negativos são aceitos. Estado parcial e complementação posterior.
- Filtros salvos no dispositivo: tipo, conta, categoria, busca, período e dias sem movimento; sem alteração de registros.
- Roadmap P27 adiciona navegação financeira compacta, preferências de frequência por conta e filtros de fechamento. Nenhuma função removida. V4 mantido e V5 desativado.

## 1.10.10 — Produtividade no lançamento (candidata V4)

- Duplicação revisável de despesas e receitas simples com data de hoje, sem copiar IDs, vínculos ou metadados. Exclui parcelas, recorrências, cartões e transferências.
- Modelos favoritos locais, ordenação prioritária e acesso direto pelo menu Adicionar. Nenhuma alteração automática dos dados financeiros.
- P24 parcial: edição em massa, rascunhos, filtros favoritos e reclassificação permanecem planejados. V4 preservado; V5 desativado; publicação condicionada a testes e autorização.

## 1.10.9 — Saldos e conciliação no extrato (candidata V4)

- Saldo inicial/final do período, saldo diário e após cada movimento pelo histórico integral, independentemente de busca, categoria e paginação; contas sem cartão separadas de cartões.
- Conferência direta por conta/data, diferenças, status parcial e dias sem movimentação opcionais. Nenhum lançamento automático de ajuste.
- Roadmap atualizado com as 24 melhorias aprovadas. Schema V4 preservado; V5 desativado; publicação condicionada a CI e autorização.

## 1.10.8 — Produtividade e recorrências V4 (candidata)

- Última data e conta salvas localmente, Hoje, Salvar e lançar outro, sugestões históricas e lançamento em lote atômico.
- Central de recorrências com receitas/despesas, periodicidade mensal/semanal/quinzenal/anual, vigência, modo manual/automático, estimativas variáveis, pagamentos e recebimentos parciais, calendário e indicadores.
- Detecção de coincidências e sugestões de cadastro sem alterações automáticas. Novas ocorrências automáticas têm ID determinístico; recorrências legadas permanecem compatíveis.
- Schema 4 e coleções existentes preservados; V5 desativado. Publicação condicionada a testes e autorização específica.

## 1.10.7 — Desktop compacto (candidata V4)

- Densidade compacta padrão no PC: cabeçalho, menu, cartões, extrato, calendário, tarefas e formulários; sem alterar a interface por toque.
- Mantém navegação, segurança, sincronização, dados V4 e migração V5 desativada. Publicação exige autorização específica.

## 1.10.6 — Dispositivos e sessões temporárias (candidata V4)

- Modo temporário explícito com escritor independente, confirmação remota e reaproveitamento de consultas sem mudanças.
- Central de dispositivos com rótulos no Drive, grupos permanentes/temporários/arquivados e consolidação verificada sem exclusão de arquivos.
- Temporários inativos há 24 horas entram na consolidação automática; origens arquivadas permanecem disponíveis para mesclagem e reativação; schema V4 e migração V5 desativada.


## 1.10.5 — Auditoria visual (candidata V4)

- Pareamento explícito de gráficos preenchidos, metas fluidas e hero de largura integral no PC.
- Filtros de extrato compactos, fechamento por conta alinhado, cores semânticas para variação de despesas e datas visuais em pt-BR.
- Projeção com eixo monetário incluindo zero, alertas espaçados, sugestões do Assessor com quebra e diálogos centralizados no desktop.
- Subcartões de vidro mais leves, contraste e preferências de acessibilidade preservados; ação destrutiva destacada.
- Schema V4 e namespace intactos, V5 desativada, autorização anterior não herdada; publicação condicionada a CI, validação visual e autorização específica.

## 1.9.5 — Produtividade e usabilidade (candidata V4)

- Atalhos diretos na lista de transações para despesa, receita e transferência, reutilizando o formulário revisável e a data do mês selecionado.
- Filtro por conta (inclui origem e destino de transferências), combinado com tipo e pesquisa por palavras independentes, sem distinção de acentos; botão para limpar filtros.
- Busca global por Finanças, Agenda e Tarefas, com palavras fora de ordem.
- Histórico exibido em lotes de 60, com totais de todos os resultados filtrados e acesso aos registros restantes; exportação CSV continua integral.
- Controles ajustáveis a telas estreitas; nenhuma mudança nas fórmulas, dados, Drive, namespace V4 ou ativação V5. Versão e cache PWA sincronizados; publicação ainda bloqueada.

## 1.9.4 — Aurora P10.5 (publicação V4 autorizada)

- Diálogos nomeados para leitores de tela; foco inicial, contenção de teclado, retorno ao controle de origem e proteção contra remoção de um diálogo recém-aberto por uma animação anterior.
- Respeito às preferências de redução de transparência e alto contraste; títulos longos quebram sem comprimir o botão de fechar.
- Versão do app, pacote, lockfile e cache PWA sincronizados; incrementos de versão deixam de herdar autorização de publicação anterior.
- Schema V4, armazenamento, sincronização e regras financeiras inalterados. V5 desativada; publicação autorizada em 20/12/2026 exclusivamente para a 1.9.4, condicionada ao CI e preflight. Verificações físicas e geometria real ainda pendentes.

## 1.9.3 — Aurora P10.4 (publicação V4 autorizada)

- Verificação do PWA compara versão em uso com o worker entregue pelo servidor, sem cache, e não afirma atualização quando não conseguiu verificar.
- Cabeçalho desktop com busca global, Drive, horário de sincronização e novo registro.
- Painéis financeiros e listas em múltiplas colunas, contas em grade, projeção e fechamento lado a lado; preserva layouts menores.
- Atalhos usam diálogos existentes e não substituem rascunhos abertos. Testes de versão/cache acompanham o pacote. V4 ativo e migração V5 bloqueada. A autorização expressa de 20/12/2026 permite publicar somente 1.9.3 após CI e preflight; verificações físicas permanecem pendentes.

## 1.9.2 — Aurora P10.3 (candidata V4, não distribuída)

- Navegação lateral adaptativa a partir de 768 px; Drive acessível em todas as áreas.
- Painéis lado a lado a partir de 1024 px em Início, Agenda e resumo financeiro, sem mudar a ordem personalizada.
- Modais, teclado virtual, toque e Assessor ajustados ao espaço disponível. Schema V4 e política bloqueada preservados.

## 1.9.1 — VIDA+ Glass Aurora (candidata V4, não distribuída)

- Verificação manual do PWA distingue conexão ausente, instalação, atualização em espera, erro e ausência de atualização no servidor; evita confirmação falsa e não força recarga.
- Consolida P10.1 e P10.2 (PRs #45 e #46): identidade Aurora, navegação móvel, atalho Drive, teclado e formulários.
- Versão do app, pacote, lockfile, política preparada e cache PWA sincronizados; mantém instalação atômica e revisão de atualizações.
- Schema V4, namespace, backups e homologação V5 1.9.0 preservados. Distribuição e ativação V5 bloqueadas; verificações físicas pendentes.

## 1.9.0 — Versão tecnicamente preparada (NÃO DISTRIBUÍDA)

- Consolidação de RC1 (ponte V4/V5, bloqueio de downgrade, atualização segura), RC2 (ensaio controlado, recuperação e quarentena) e RC3 (diagnóstico de prontidão, validação de Drive/PWA e limites).
- Identificadores de versão 1.9.0 harmonizados no app, pacote, workers e Central. Schema produtivo 4, ativação V5 falsa; chaves, backups e namespace de homologação preservados.
- Política explícita de distribuição V4 fail-closed: Pages depende de testes, main, versão/schema compatíveis, verificações físicas e autorização separada registradas. Estado atual preparado e bloqueado.
- 305 testes locais aprovados; nenhum gate físico pendente considerado concluído. PR #42 em rascunho, sem merge, tag, release pública ou publicação produtiva.

## 1.8.18 — Candidato 7D (auditoria técnica e protocolo de liberação)

- Ensaio sem réplicas não certifica reconciliação; relatório financeiro independente verifica conservação em centavos e sinaliza categorias pendentes.
- Bloqueio de lançamentos não positivos e agregados excessivos; leitura local e publicação Drive validam inventário/tombstones. Histórico V4 e V5 limitado a 32 MiB por conjunto.
- Backup de reversão exige inventário consistente; commit de simulação recusa namespaces produtivos.
- 264 testes locais aprovados. Protocolo e gates de migração/reversão documentados. Produção NO-GO até confirmação física, conciliação privada e autorização separada; sem merge ou ativação.

## 1.8.17 — Candidato 7D (PWA e offline isolados)

- PWA HTTPS com manifest próprio e cache de recursos estáticos verificado por SHA-256, sem tokens ou dados e sem atualização forçada durante uso.
- Abertura explícita da base V5 já verificada no aparelho sem OAuth ativo; reconexão somente à mesma pasta e identidade.
- Cópias locais de campos de rascunhos com revisão e recuperação manual; sem execução de comandos, sem exclusão automática.
- Retomada do ciclo de sincronização após reconexão quando opt-in, autorização e guardas permitem.
- 258 testes locais aprovados. Instalação e funcionamento físico em iPhone/Android/desktop, notificações nativas e vibração ainda não comprovados. Migração e merge desativados.

## 1.8.16 — Candidato 7D (paridade funcional)

- Restaura Início personalizável, busca global, atalhos e FAB completo no shell V5 isolado; layout local por aparelho/pasta, sem chaves V4.
- Ajustes com nome, tema e preferências, revisão/backup antes de gravar; integração com Central de segurança e sincronização.
- Recorrências de novo mês revisáveis e determinísticas; lembretes em primeiro plano opt-in, sem alterações automáticas de histórico. Navegação bloqueada quando há rascunho protegido.
- 252 testes locais aprovados; paridade física, notificações nativas, PWA offline e fluxos destrutivos ainda não habilitados na homologação. Sem merge ou ativação da migração.

## 1.8.15 — Candidato 7D (migração e recuperação segura)

- Auditoria V4/V5 sem ativação, verificação de inventário e recusa de réplicas divergentes marcadas como conciliadas.
- Ensaio de restauração integral em memória com verificação de hashes, referências e bytes originais V4/V5; exportação recuperável sem substituir dados ativos.
- Checkpoint verificável do histórico Drive V4/V5 com leitura dupla, validação causal e limite de 32 MiB; nenhuma exclusão automática. Limites de retenção de 400/500 arquivos mantidos.
- Revisão explícita de divergências V4, preservando a evidência original e sem rebaixar V5.
- 247 testes locais aprovados; testes físicos Safari/Drive e paridade integral da interface pendentes. Sem merge ou ativação.

## 1.8.14 — Candidato 7D (reconciliação causal)

- Recibos causais opcionais e verificáveis por SHA-256 referenciam snapshots imutáveis já observados; preservam a leitura do histórico anterior.
- Edições/exclusões sequenciais propagam sem falsa quarentena quando há prova da versão exata. Conflitos concorrentes reais ou sem prova continuam bloqueados, sem escolha por relógio.
- Revisão explícita por registro, vinculada ao digest remoto e à revisão local; reavaliação manual de falsa quarentena comprovada, mantendo seu arquivo. Reconhecimentos sem alteração não geram envios redundantes.
- Regresso em três dispositivos simulados pelo transporte HTTP Drive; 238 testes locais aprovados. Produção V4, migração desativada, sem merge. Teste Safari/Drive real desta revisão pendente.

## 1.8.13 — Candidato 7D (correção de sincronização)

- Sincronização manual e automática em todas as áreas integradas da homologação, inclusive Finanças, Cartões, Faturas e Assessor.
- Proteção específica dos rascunhos e revisões; descarte explícito de rascunhos especializados; clique manual compatível com foco persistente no Safari.
- 227 testes locais aprovados; E2E ampliado, execução no Chromium e validação física/Drive real pendentes. Produção V4 inalterada; sem merge ou migração.

## 1.8.12 — Candidato 7D (P3/P4)

- Sincronização manual e automática de 60 segundos no shell real V5 isolado; sem reautorização automática, sem sobrescrever rascunhos e sem sincronização em segundo plano.
- OAuth de teste por pasta/aparelho, escopo drive.file, token em memória e bloqueio do Client ID produtivo. Protocolo validado com GIS/HTTP simulados; login e Drive reais pendentes.
- Proteção de ancestral remoto, histórico de quarentena revisada preservado e 225 testes locais. Sem merge, deploy ou migração V5.


## 1.8.11 — 2026-12-19 (proposta, homologação)

- Central de segurança real: importação/recuperação seletiva V4/V5, backup manual verificado, exportações, integridade SHA-256 de referências e retenção integral sem exclusão. Proteção de cartão, parcelamento, histórico executável, configurações e tombstones.
- 222 testes locais aprovados; Chromium em três dimensões. Sincronização no shell, OAuth/Drive real e aparelhos físicos pendentes; produção V4 mantida.

## 1.8.10 — 2026-12-19 (proposta, homologação)

- Cartões e Faturas no shell de Finanças V5 com revisão especializada, ledger real, pagamento parcial e associação explícita pelo Assessor. Parser real do Assessor prepara comandos puros com confirmação conjunta e undo por revisão.
- 217 testes locais aprovados e Chromium em três dimensões. Produção V4 mantida; importação/recuperação, sincronização no shell, OAuth real e aparelhos físicos pendentes.

## 1.8.9 — 2026-12-19 (proposta, homologação)

- Formulários financeiros reais de transações não crédito, contas, categorias, orçamentos, metas, modelos, recorrências e fechamentos no controlador assíncrono V5; revisão detalhada e desfazer de compras em lote.
- 214 testes locais aprovados, Chromium em três dimensões; cartões/faturas reais, Assessor e outras rotas ainda pendentes. Produção V4 mantida.

## 1.8.8 — 2026-12-19 (proposta, homologação)

- Formulários reais de Tarefas e Agenda conectados ao controlador assíncrono V5 em rota loopback, com revisão, backup verificado, undo e isolamento de armazenamento.
- 211 testes locais aprovados e Chromium em três dimensões. Produção V4 mantida; restantes rotas, OAuth real e aparelhos físicos pendentes.

## 1.8.7 — 2026-12-19 (proposta, homologação)

- Planejamento compartilhado de operações e ajustes, recorrência atômica, desfazer do Assessor e proteção de novas violações operacionais.
- Aba Operações em candidato V5 com prévia, confirmação, backup e undo. 208 testes locais aprovados e Chromium em três dimensões.
- Persistência produtiva V4 mantida; integração assíncrona integral, OAuth real e testes físicos seguem pendentes.

## 1.8.6 — 2026-12-19 (proposta, homologação)

- Planejador compartilhado de lançamentos e revisão financeira do Assessor; persistência V4 mantida em produção.
- Candidato V5 com lote confirmado, undo por revisão, importação, scheduler e rota OAuth exclusivamente de teste, pasta verificada e retenção conservadora.
- 201 testes locais aprovados, validação Chromium em três dimensões. OAuth real, aparelhos físicos e demais rotas operacionais seguem pendentes; migração V5 desativada.

## 1.8.2 — 2026-12-18 (proposta)

- Revisão explícita de compras por cartão e conta informada, pagamento integral/parcial/antecipado como transferência, sem duplicar despesa.
- Pagamento manual e pelo Assessor, confirmação extra de operação semelhante, ID estável e restauração em falha de persistência.
- Diferencia valor total e valor unitário de parcela; divide centavos exatamente e preserva a distribuição quando edição não altera valor.
- Aviso de candidatos históricos a faturas registradas como despesas, sem reclassificar. Motor de faturas/limites ainda planejado.
- 113 testes locais aprovados (85 núcleo, 28 interface), schema v4 e Drive inalterados.

## 1.8.1 — 2026-12-18

- Validação monetária estrita, fechamento integralmente validado e restauração em memória quando gravação de lançamentos/fechamentos falha.
- Diagnóstico somente leitura; projeção sem contas fictícias, comparação mensal corrigida, orçamento por centavos e ordenação determinística.
- Saldos agregados em uma passagem, melhor legibilidade de valores extensos, estados de foco e navegação.
- 98 testes locais aprovados, schema v4 e Drive preservados. Teste visual real e Safari/iPhone pendentes.

## 1.8.0 — 2026-12-18

- Sugestões locais de categoria e conta em lançamentos novos, confirmação explícita e sem alterações no histórico.
- Personalização da tela inicial por aparelho: visibilidade, ordem e restauração; sincronização e backup preservados.
- Mitigação de zoom acidental em campos e botões, sem bloquear zoom intencional. Validação física iPhone/Safari pendente.
- Importação CSV/OFX adiada; schema v4 e sincronização mantidos.
- 88 testes locais aprovados (69 de núcleo e 19 de interface).

## 1.7.0 — 2026-12-18

- Central de segurança da sincronização com dispositivos observados, versão/schema, histórico, diagnóstico e contagem de divergências e alterações.
- Backups locais rotativos, exportação e recuperação seletiva com prévia e validação.
- Sincronização automática opcional a cada minuto em primeiro plano com autorização em memória; proteção contra sobreposição e falhas de integridade.
- 82 testes locais aprovados (65 de núcleo e 17 de interface), validação real pendente; deploy #29 concluído.

## 1.6.3 — 2026-12-18

- Corrige sobrescrita de contas e categorias na primeira sincronização: padrões não editados não são tratados como alteração recente, e edições explícitas permanecem sincronizáveis.
- Preserva lançamentos e exclusões; interrompe a mesclagem se um lançamento local depende de um padrão excluído remotamente.
- Trata padrões legados ambíguos em clientes sem sincronização/arquivo próprio; não recupera automaticamente dados anteriormente sobrescritos.
- Inclui seis testes de regressão de sincronização; 71 testes locais aprovados.

## 1.6.2 — 2026-12-18

- Estabiliza a migração v4 e impede gravação sem backup confirmado ou aplicação de schema futuro.
- Corrige navegação e seleção do calendário, alinhamento da grade e validação de datas.
- Adiciona testes dedicados a modelos, projeção, migração, compatibilidade de snapshots e agenda; 65 testes locais aprovados.
- Reconcilia documentação; mantém pendente a validação em aparelhos reais; deploy #27 concluído.

## 1.6.1 — 2026-12-18

- Registra etapa de estabilização e prioridades 5–9 aprovadas no roadmap.
- Atualiza a referência à versão publicada 1.6.0 e ao schema v4, sem implementar as novas funcionalidades.

## 1.6.0 — 2026-12-17

- Adiciona modelos reutilizáveis de despesas e receitas; usar um modelo abre o lançamento preenchido para revisão, sem gravar automaticamente.
- Inclui modelos na sincronização pelo Google Drive e protege contas/categorias associadas contra exclusão.
- Adiciona projeção de caixa de 30 e 90 dias por conta, usando saldos conferidos, lançamentos futuros e contas fixas ativas.
- Projeção é somente leitura: exibe saldos estimados e movimentos considerados, sem criar lançamentos.
- Migra o armazenamento local para schema v4 com backup automático prévio e atualiza o cache da PWA para 1.6.0.

## 1.5.8 — 2026-12-17

- Adiciona fechamento diário por conta, com comparação do saldo informado contra o saldo calculado até a data escolhida.
- Sincroniza os fechamentos pelo Google Drive e permite corrigir um fechamento existente sem criar duplicatas.
- Adiciona comparativo mensal de receitas, despesas, resultado e saldos calculados por conta.
- Melhora navegação por teclado e rolagem da barra de seções financeiras em telas estreitas.
- Migra o schema para v3 preservando os dados atuais e criando backup automático antes da migração.
- Documenta o limite da conciliação: diferenças indicam onde revisar, mas a identificação exata exige extrato bancário.

## 1.5.7 — 2026-12-17

- Corrige o ícone da nuvem no cartão do Google Drive.
- Reposiciona o botão flutuante em telas largas e libera o zoom do navegador para acessibilidade.
- Registra verificações de regressão para o ícone e o zoom.


## 1.5.6 — 2026-12-17

- Adiciona busca local por transações, compromissos e tarefas, com abertura do item selecionado na área correspondente.
