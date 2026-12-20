# VIDA+ 1.9.0 — Plano de migração controlada V4 → V5
Data: 20/12/2026. Status: **1.9.0 preparada tecnicamente em branch candidata; sem autorização de merge, deploy de produção ou migração**.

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


## 9. RC3 — auditoria técnica de prontidão (20/12/2026)

**Decisão:** candidato técnico RC3, NO-GO para distribuição e ativação em produção. Nenhuma verificação física nova foi confirmada. Não antecipar a migração nem substituir a revisão humana por diagnósticos automatizados.

| Achado na revisão RC2 | Correção RC3 | Evidência |
|---|---|---|
| Arquivo Drive com nome reservado e metadados incompatíveis era descartado da listagem | Falha fechada para metadados inválidos/duplicados dos namespaces V4/V5; validação de inventário e tombstones legados | Mock HTTP: ausência de upload e preservação do arquivo |
| Réplica V4 podia reaparecer entre observação e tentativa de envio V5 | Segunda observação com digest/IDs verificados antes de aceitar ou publicar; divergências em quarentena | Injeção de escritor V4 tardio e digest forjado; sem envio |
| Limite de snapshots podia ser alcançado após primeira leitura; novo snapshot poderia ultrapassar memória da leitura seguinte | Rechecagem do limite 500 antes de ler mídias, verificação de bytes do histórico mais o candidato antes de POST | Crescimento concorrente e payload excessivo bloqueados; 400/500 e 32 MiB continuam limites conservadores |
| Shell HTTPS com query de navegação podia escapar do cache versionado | Navegações para raiz com query usam a mesma versão instalada; URLs de script/API com query não são cacheadas | Teste de worker com navegação e rede não interceptada |
| Rascunho agregado com linhas inválidas/duplicadas podia falhar na UI ou ser sobrescrito | Validação do arquivo antes de ler/alterar; corrupção bloqueia, não apaga; Central de rascunhos respeita guarda de navegação | Fixtures corrompidas preservadas |
| Botão manual de sync podia receber clique durante sync automático | Controles de sync/revisão desabilitados durante operação e erro assíncrono tratado | Regressão de concorrência existente |
| Workflow Pages acionável manualmente em branch candidata | Condição explícita refs/heads/main no job deploy; workflow de testes do PR permanece | Teste estático de gate, main não alterada |

### Central de Prontidão
- Diagnóstico somente leitura da homologação: gate de código, schema, conservação financeira/categorias, quarentena, referências SHA-256, par V4/V5, restauração em memória, estimativa local, rascunhos, capacidades/browser e estabilidade da revisão. Se a revisão muda, resultados anteriores perdem validade. Volumes acima do alerta requerem análise especializada.
- Checklist exportável sem registros, valores financeiros, tokens, IDs de arquivos ou bytes de backup; nenhum botão autoriza distribuição ou ativação. O CI e as confirmações externas não são inferidos pela interface. Resultados locais não confirmam quota real nem atualização física.
- Regres­são local: 93 smoke + 28 UI + 180 módulos = **301 testes**, 14 novos em relação à RC2, além do worker existente ampliado. Casos cobrem paridade previamente existente, integridade, locks, recuperação, namespaces, proteção do workflow, UI JSDOM e controle fail-closed da prontidão.

### Gates definitivos para futura distribuição V4
1. CI do candidato final verde conferido no PR, proteções da main verificadas, revisão de alterações concluída.
2. RC1, RC2 e RC3 físicos: iPhone/Safari/PWA, atualização sem perda de dados e rascunhos, operação offline/reconexão; pelo menos outro navegador/dispositivo usado.
3. Homologação Drive real: OAuth, dois dispositivos, primeira/última sync, edição/exclusão e conflito, expiração/permissão, falha de rede e recuperação de backup. Verificar manualmente capacidade e retenção; revisar notificações/vibração nativas ou decidir escopo explicitamente.
4. Paridade física dos fluxos críticos V4/V5 de todas as áreas, backup/restauração e resultado sem falha crítica. Aprovação expressa do proprietário para distribuição somente V4 e posterior merge pelo proprietário.

### Gates adicionais para futura ativação V5
5. Inventário privado de instalações e versões, comprovante de congelamento de todos os escritores V4 (inclusive offline). A segunda leitura e os Web Locks **não** são fence global; ausência de prova implica NO-GO.
6. Conciliação da base real e réplicas, saldo/centavos por conta/competência, IDs, tombstones, histórico, inventário, categorias e capacidade. Nenhum dado pessoal enviado a GitHub ou ambiente de teste.
7. Backup V4 privado independente com readback SHA-256 e restauração comprovada, checkpoint Drive, prévia exata e protocolo de rollback.
8. PR específico de ativação, janela aprovada e um aparelho piloto; nova autorização para expansão. Qualquer alteração V5 posterior exige recuperação seletiva, não downgrade.

Todos os gates externos acima permanecem independentes e pendentes até comprovação explícita. Verificações físicas declaradas em 1.8.18 não equivalem a RC1/RC2/RC3. Não há autorização de merge, distribuição ou ativação.


## 10. Preparação técnica da 1.9.0 — 20/12/2026

**Situação: PREPARED / NO-GO de distribuição e ativação.** O número 1.9.0 é a versão estável preparada, não uma liberação pública; sem tag, release, merge ou Pages produtivo.

- Consolidação de RC1, RC2 e RC3 sem alteração de schemas, chaves, dados ou funcionalidades. O shell V4 permanece em `www/`; a homologação conserva origem, credencial de teste, pasta e armazenamento existentes. Não copiar dados reais para o GitHub.
- Versões alinhadas no package/lock, APP_VERSION, runtime, Central e caches V4/V5; a nomenclatura RC2 no ensaio representa o cenário histórico e permanece intencionalmente.
- Política `release-policy.json` com status prepared, distribuição/validações físicas false e aprovação null. O job de implantação Pages da candidata exige CI, ref main e gate de distribuição explicitamente verdadeiro; arquivo ausente/ilegível, versão/schema incompatíveis ou aprovação ausente fecham o gate. Não é autorização administrativa nem modifica workflow já implantado na main. Uma autorização futura requer registro explícito e revisão em PR; não autoriza V5.
- Auditoria GitHub: main no commit `ac2b8394abd6e0933540eb53f4b03ad874fce8b3`, protegida; required_status_checks `test` com enforcement_level everyone; auto-merge do repositório false; PR #42 aberto em rascunho. Endpoint de proteção administrativa completa respondeu 403; rulesets listados vazios, não inferir requisitos de revisão/bypass adicionais. Confirmar os detalhes administrativos antes de qualquer aprovação de distribuição. Nenhuma regra foi alterada.
- Regressão local: 93 smoke + 28 UI + 184 módulos = 305 casos, quatro novos de política, consistência de versão e preservação de envelope; gate testado em main e branch candidata com resultado bloqueado.
- Pendências: todas as verificações físicas RC1/RC2/RC3 não confirmadas e a atualização/validação da 1.9.0, proteção administrativa detalhada, capacidade e autorização de distribuição. Para a posterior ativação, manter requisitos privados de inventário, congelamento global, conciliação e backup verificado. Nenhuma aprovação é inferida de teste automatizado ou publicação da homologação.

### Revalidação autônoma do laboratório — 20/12/2026

- Falha corrigida apenas no servidor de QA: imports transitivos dos painéis RC2/RC3 não estavam na allowlist. O teste de regressão verifica os módulos e a ausência de rotas produtivas.
- Testes locais: 306/306 (93 smoke, 28 UI, 185 módulos). Preview estático do laboratório (Chrome remoto, sem comunicação externa, somente dados gerados): criação revisada de tarefa, backup confirmado e referência SHA-256, persistência de tarefa após reload, rascunho não confirmado recuperável após reload. Ensaio RC2 completou reversão e conservou o saldo fictício; diagnóstico RC3 registrou 11 verificações, 0 bloqueios e 17 pendências, inclusive service worker.
- A prova acima é limitada ao laboratório e não substitui testes físicos ou de OAuth/Drive remotos. O pacote HTTPS publicado não precisou ser alterado: os quatro módulos já estavam presentes em seus assets. A política continua PREPARED/NO-GO; V4 ativo, V5 não ativado, sem autorização de merge, publicação ou migração produtiva.
