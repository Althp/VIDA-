# VIDA+ 1.9.0 — Plano de migração controlada V4 → V5
Data: 20/12/2026. Status: **RC2 autorizada e implementada em branch candidata; sem autorização de merge, deploy de produção ou migração**.

## 1. Evidências e decisão atual

- Base do plano: candidato 1.8.18, PR #42, commit `2cbe1c28141e6969173a73d0897a1838ed2a0a6d` (264 testes locais; GitHub Actions concluído com sucesso).
- Em 20/12/2026 o proprietário declarou concluídas com sucesso três validações físicas: sincronização entre dispositivos, operação offline com reabertura e reconexão, e verificação de backup na Central de Segurança. Evidência declaratória, sem logs/identificação de versões de navegadores fornecidos nesta confirmação. Não equivale a validação de todos os cenários físicos, produção ou dados reais.
- Homologação continua isolada. `DB_VERSION=4`, `ACTIVE_SCHEMA=4`, `V5_ACTIVATION_ENABLED=false`. PR #42 permanece rascunho. Não alterar a aplicação publicada nesta fase.
- O código da 1.8.18 é um candidato de homologação: o shell produtivo ainda usa a chave V4 e o boot V5 está preso ao namespace de teste. O commit de migração com override é expressamente restrito ao namespace de simulação. Portanto não basta mudar a flag.
- V4 antiga pode trabalhar offline; o Drive não oferece um lock global transacional entre os dispositivos. Web Locks é por origem/perfil. Não confiar em carimbo de hora, SW, token OAuth ou flag local como exclusão global de escritores.
- Decisão: **GO para planejamento; NO-GO para ativação real**.

## 2. Arquitetura e fases propostas (cada execução exige autorização)

| Fase | Escopo | Critério de aceite / parada |
|---|---|---|
| 1.9.0-RC1 — ponte V4/V5 | Projetar e implementar, em branch isolada, seleção explícita de schema e rotas compartilhadas; modo V4 continua operacional, V5 somente em prévia fictícia. Bloqueio de downgrade, escrita/merge legados sobre base V5 e import incompatível. SW preserva sessão e dados; atualização sem ativação forçada. | Toda regressão atual + novos testes passam, leitura V4 preserva bytes, atualização não migra, formatos desconhecidos falham fechados. Nenhum dado real ou credencial produtiva no laboratório. Se qualquer rota antiga puder gravar V5, parar. |
| 1.9.0-RC2 — migração ensaiada e fences | Preparar protocolo de estado explícito (V4, congelado, prévia, commit pendente, V5 confirmado, recuperação/pausa); backup/readback, comparação antes de commit, idempotência, falha injetada e quarentena. Coordenar versões ativas e reconciliação de réplicas; testar dois escritores e cliente desatualizado/offline voltando. | Repetição sem duplicidade, interrupção/reinício recuperável, zero alteração de V4 em prévia ou abort, V5 nunca escrito na pasta V4. Conciliar histórico e evidências sem exclusão. A ausência de coordenação global não pode ser mascarada. |
| 1.9.0-RC3 — prontidão operacional | Homologar o candidato final nas versões de navegador e aparelhos efetivamente usados, com dados fictícios. Verificar instalação/atualização PWA, rotas críticas e comportamento de conflito, expiração OAuth, quota e recuperação. Preservar preferências e documentar limitações aceitas. | CI verde, registro de evidências por versão e aparelho, sem falha crítica, protocolo de rollback ensaiado. Gate para pedir autorização de distribuição, não de migração. |
| 1.9.0 — distribuição sem migração | Futuro PR de produção revisado e aprovado separadamente, versão compatível inicia em V4; atualizar todos os clientes e encerrar abas/PWAs antigos. Não criar pasta V5 real nem transmitir dados enquanto gate de ativação estiver fechado. | Versões dos aparelhos conferidas; V4 continua operacional e nenhum upload V5. O proprietário decide merge; agente não faz merge. Se houver dispositivo antigo ou estado desconhecido, não prosseguir. |
| Janela de migração — ativação explícita | Somente após aprovação específica, congelar escritas V4, conciliar todas as cópias e preservar backups; migrar um aparelho piloto, validar os resultados, só depois liberar V5 em outros. | Todos os critérios da seção 4 e rollback comprovado. Sem aprovação ou divergência, abortar e manter V4. |

**Decisões propostas para RC1/RC2:** manter fonte V4 intacta e tratar o candidato V5 em namespace próprio/área de preparação; avaliar pasta de produção V5 separada tanto da V4 quanto da pasta fictícia (nenhuma pasta criada agora). O usuário deve atualizar todos os escritores; clientes V4 que retornarem serão tratados como fonte legada não confiável, com prévia de diferenças e quarentena, jamais substituindo V5. Se for impossível comprovar o congelamento de todos os escritores, suspender ativação. Evitar nova infraestrutura paga ou sincronização de dados pessoais via GitHub.

## 3. Checklist privado antes de uma janela futura

- Inventário de aparelhos e abas (nome local, versão, status, última sincronização confirmada). Encerrar os que não forem atualizados.
- Estimar volume de dados e espaço de armazenamento. Limites atuais: alerta 400 snapshots V5, parada em 500, leitura até 32 MiB por conjunto; não apagar ou truncar histórico para ganhar espaço. Se necessário, planejar retenção verificada antes da migração.
- Congelar escritas e sincronizações V4. Verificar o último snapshot de todos os aparelhos e comparar IDs/bytes/canonização, tombstones, configurações e histórico, sem LWW por hora.
- Conciliação financeira privada: contas/saldos por conta e data, receitas, despesas, transferências, parcelas, fechamentos, categorias e demais coleções. Resolver diferenças explicitamente. Ausência de réplica não é prova de conciliação.
- Preservar o V4 original (bytes exatos + SHA-256 + inventário) no aparelho e cópia privada independente, além dos snapshots Drive e backups anteriores; testar leitura e restauração offline. Nenhum JSON pessoal entra no GitHub ou homologação. Não realizar este checklist operacional nesta fase de planejamento.

## 4. Janela de ativação futura (ordem obrigatória)

1. Autorizar expressamente a ativação da migração, definir janela e aparelho piloto; confirmar que todos os aparelhos relevantes estão atualizados e sem escritores V4 ativos.
2. Fixar fonte consolidada imutável. Validar integridade, referências, saldo, inventário por coleção e SHA-256. Exportar e reler backup privado antes de qualquer alteração.
3. Executar prévia pura de transformação. Preservar IDs, valores em centavos, datas, grupos de parcelas, histórico, configurações, metadados e tombstones. Perfis/cartões só por confirmação explícita; não inferir faturas, limites, vencimentos ou alocação de movimentos antigos.
4. Comparar inventários e todos os campos legados, somas por conta/competência e conservação das transferências. Qualquer divergência, categoria pendente sem decisão, erro de armazenamento ou revisão alterada cancela o commit.
5. Persistir candidato V5 com lock local/revisão esperada e backup confirmado, reler, validar e registrar digest. Sem ativação de funcionalidade, envio ou escrita concorrente até confirmação integral. Nunca publicar no namespace/pasta da V4 ou da homologação.
6. Piloto: confirmar extratos, saldos, cartões/faturas, agenda, tarefas, Assessor, backup, fechamento, busca, preferências e offline. Confirmar primeiro upload V5 e readback em área produtiva explicitamente autorizada. Solicitar nova aprovação antes de liberar demais clientes.
7. Liberar demais aparelhos gradualmente a partir do V5 confirmado. Revisar legado divergente apenas via recuperação seletiva com backup e revisão. Permanecer monitorando conflitos, falhas de rede e quota.

## 5. Matriz de recuperação e critérios GO/NO-GO

| Caso | Conduta |
|---|---|
| Falha prévia / backup / versão / conflito antes do commit | Interromper; preservar V4 original, fontes e backups; nenhuma publicação V5 |
| Interrupção durante persistência | Manter estado bloqueado; examinar bytes e revisão, restaurar a cópia identificada somente se segura e autorizada; não repetir cegamente |
| V5 confirmado sem novas gravações ou uploads | Preservar ambos os formatos. Possível reversão futura ao V4 original após provar ausência de mudanças e obter autorização |
| V5 com novas gravações ou uploads | Não fazer downgrade automático. Congelar escritores, exportar base V5 e histórico integral, reconciliar alterações em ambiente separado. Faturas/alocações podem não ter representação V4 |
| Cliente V4 antigo reaparece ou snapshot diverge | Quarentena + revisão, pausar upload; não apagar nem sobrescrever fonte |
| Storage/Drive no limite, erro de OAuth ou readback inconclusivo | Pausar e preservar estado; exportar evidências e resolver antes de continuar |

**GO futuro:** versões e escritores controlados, backup e restauração comprovados, inventário/valores idênticos, nenhuma alteração não explicada, CI verde, testes físicos do candidato final registrados, e autorização explícita. Qualquer item ausente = NO-GO. As três verificações declaradas na 1.8.18 não substituem os testes da ponte e do candidato 1.9.0 nem a conciliação da base produtiva. Notificações nativas/vibração, teste de atualização real e cenários de erro OAuth/Drive ainda precisam de confirmação ou decisão explícita de escopo.

## 6. Próxima autorização proposta

Aprovar somente a implementação de **1.9.0-RC1 — ponte V4/V5 e distribuição segura**, incluindo testes de compatibilidade e bloqueio de escrita indevida, em branch isolada, atualizando PR/roteiro e homologação fictícia. Manter main, produção, migração, dados e pastas reais intocados; sem merge. RC2/RC3, distribuição e ativação ficam sujeitos às respetivas autorizações futuras.


## 7. Registro de implementação RC1 — 20/12/2026

- V4 permanece o único schema gravável no shell legado. RC1 distingue ausência, legado, V5 protegido, futuro, dados inválidos e falha de acesso. V5/futuro mantêm o objeto original sem normalização; interface apresenta proteção e exportação do bruto local. JSON sintaticamente corrompido só permite recuperação explícita se o original estiver confirmado na chave de corrupção; schemas desconhecidos não podem ser restaurados por cima.
- Guardas antes da gravação, normalização, importação (incluindo rechecagem após confirmação), recuperação, backup de merge e upload V4. Chaves e credenciais existentes preservadas, sem upload produtivo. Para V1–V3 mantém compatibilidade; se já existir backup diferente, guarda original em chave separada, sem sobrepor.
- Worker legado exige todos os recursos, cache versionado, sem skipWaiting/clients.claim, sem fallback HTML para scripts, sem cache dinâmico de API. Fechar todas as janelas após salvar rascunhos e concluir sync. O worker anterior já instalado pode continuar servindo seu shell até encerrar sessões; não há revogação retroativa.
- Homologação mantém identidade e pasta de teste, e exibe os modos V4/V5 na Central. A versão semver de código é 1.9.0-rc.1 (RC1).
- Evidência automatizada local: 93 smoke + 28 UI + 149 módulos = 270 casos; novos testes cobrem bytes V4/V5, formato inválido, corrida durante confirmação de importação, merge/upload, semver e instalação/cache isolado. Não equivale a teste físico de atualização nem autorização de migração.
- Próximo gate: verificar versão RC1 na homologação, fechar/reabrir PWA sem perda de rascunhos salvos, sincronizar dado fictício entre aparelhos e conferir Central. CI verde + aceite físico habilitam solicitar autorização RC2; não ativam V5 produtiva. Escritores V4 anteriores à RC1 não podem ser bloqueados globalmente por essa versão.


## 8. Registro de implementação RC2 — 20/12/2026

- **Escopo autorizado:** ensaio em cenário sintético independente, sem importar dados pessoais, sem fazer chamadas de rede ou gravar na base V4/V5 operacional, sem substituir OAuth/pasta de homologação ou habilitar produção. O novo módulo `www/js/migration-rc2.mjs` só é carregado pela Central de homologação.
- **Máquina de estados:** V4 → FROZEN → PREVIEW → COMMIT_PENDING → V5_CONFIRMED; pausa/revisão e reversão preservam fontes, candidatos e evidências. Cada ação usa revisão esperada e lock exclusivo por cenário. O diário persistido permite reabrir um ensaio; os artefatos imutáveis usam chaves SHA-256. A área de preparação separada nunca escreve na origem e é verificada antes de confirmar.
- **Reconciliação:** dois aparelhos fictícios inventariados, V4 anterior/offline impedem o congelamento; fonte gerada fixa, réplicas conferidas e diferenças arquivadas. A escolha explícita de manter a fonte em cada diferença, seguida de nova atestação simulada, não descarta os bytes divergentes. Aparelho desconhecido bloqueia retomada, mesmo após revisão. Nunca presumir que um cliente antigo cooperará; Web Locks só coordena abas/perfis na mesma origem e navegador.
- **Recuperação:** quota/readback inválido bloqueia o commit; interrupção antes ou depois da preparação mantém COMMIT_PENDING até retomada explícita; conteúdo de preparação conflitante pausa e não é sobrescrito. Repetir confirmação não duplica registro. Reversão simulada exige V5 sem edição e sem envio, preservando ambos os formatos; caso contrário, fica bloqueada. A Central permite executar o fluxo feliz completo, testar passos e conflitos, reabrir cenários e exportar evidências fictícias. Nenhum envio real é feito pelo ensaio.
- **Evidências locais:** 93 smoke + 28 UI + 166 módulos = 287 casos (17 novos RC2), incluindo JSDOM da Central, concorrência, revisão antiga, aparelho offline/desconhecido, falhas de backup, reinício, recuperação/rollback e preservação das chaves reais e da homologação em uso. A validação física RC1 não foi declarada: permanece pendente, juntamente com RC2 no Safari/PWA e Drive real; um teste JS não substitui esses gates.
- **Limitação mandatória:** não existe fence global confiável entre perfis/dispositivos antigos no Drive. A coordenação é um modelo local com cenários fictícios, não prova de exclusão distribuída. Em produção futura, sem inventário e congelamento comprovados de todos os escritores, NO-GO. Não realizar merge nem distribuição/ativação V5 produtiva; RC3 é uma fase posterior de prontidão, condicionada à validação física e autorização separada.
