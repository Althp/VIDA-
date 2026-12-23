# VIDA+ 1.8.18 — Auditoria final técnica e protocolo de promoção
Data: 2026-12-20. Candidato de homologação — **NÃO LIBERADO PARA PRODUÇÃO**.

## Resultado e escopo
Auditoria dos módulos de schema, runtime, finanças, cartões/faturas, transporte Drive, segurança, interface e PWA, com dados sintéticos exclusivamente. Resultado de regressão local: 87 smoke + 28 interface + 149 Node = 264 casos. O conjunto automatizado é evidência técnica, não certificado de segurança/compatibilidade física. O PR #42 fica aberto em rascunho; main não recebe alterações. DB_VERSION=4, ACTIVE_SCHEMA=4 e V5_ACTIVATION_ENABLED=false. A chave produtiva e backups existentes não são acessados pela homologação.

| Achado | Risco | Tratamento 1.8.18 |
|---|---|---|
| Ensaio sem réplicas declarava reconciliação | Falso aceite | Zero réplicas não comprova reconciliação; relatório sempre exige aprovação física e mantém releaseReady=false |
| Lançamento negativo/zero e soma agregada fora da faixa segura | Inversão ou arredondamento de saldo | Inventário rejeita valores inválidos e limita exposição bruta de centavos para preservar precisão; conservação independente BigInt por conta e competência; transferências não criam renda |
| Backup de reversão com inventário divergente | Evidência incoerente mesmo com raw íntegro | Recalcula inventário, valida conjunto de dados e tombstones, compara exatamente metadados do backup; exporta V5 atual e V4 original, não grava |
| Override de simulação com chaves produtivas possíveis | Ativação acidental | Commit de ensaio restrito ao namespace vidaplus.homologacao.v5.migration-simulation.; gate produtivo permanece falso |
| Transporte podia publicar snapshot inconsistente antes de verificar integridade financeira | Histórico contaminado | Valida inventário e registros/tombstones antes de operações Drive; leitura histórica V4 e V5 limitada a 32 MiB por conjunto, com falha fechada |
| Leitura de envelope local sem todas verificações | Renderização de base inconsistente | Valida inventário e tombstones antes de devolver DB e exige revisão não negativa |

A auditoria reporta categorias ausentes/incompatíveis sem reclassificação automática. Valores irregulares, conflito ou corrupção bloqueiam fluxo; bytes originais não são corrigidos nem descartados silenciosamente. Nenhuma garantia de ausência de bugs fora dos cenários testados.

## Gates de liberação (todos obrigatórios)
- [x] Suite de regressão local, casos adversos de migração, conflitos, reversão, cálculos e isolamento.
- [x] Comparação automatizada de inventário V4/V5, comprovação de conservação, valores em centavos, idempotência e rollback exportável; somente sintéticos.
- [ ] CI do commit final verde (verificar no PR após push).
- [ ] Homologação HTTPS com instalação PWA real e atualização 1.8.17→1.8.18 sem perder dados/rótulos/rascunhos (iPhone, Safari, Chrome/Edge, dispositivos utilizados).
- [ ] Login OAuth, primeira sincronização, edições/exclusões concorrentes, operação sem rede, expiração/permissão recusada, reconexão, recuperação de backup e validação de divergências em Drive real. Checar arquivos e hashes sem misturar pasta produtiva.
- [ ] Paridade física de funcionalidades críticas, revisão dos lembretes nativos, vibração e PWA; confirmar comportamento manual de recorrência e recuperação de rascunhos, sem automação financeira silenciosa.
- [ ] Inventário dos aparelhos produtivos e exclusão de escritores V4 durante janela de migração, auditoria privada da V4 real (não enviar dados ao repositório/site de teste), conciliação do Drive real sem divergências.
- [ ] Capacidade de armazenamento verificada: alerta histórico 400, limite 500 V5, limite de leitura 32 MiB por conjunto, backups locais preservados e testados com espaço disponível. Se ultrapassar limite, parar e projetar retenção verificada; não apagar histórico.
- [ ] Aprovação explícita do proprietário para um PR separado de ativação, estratégia de distribuição, janela e controle de escritores. A autorização atual não contempla merge ou migração.

## Protocolo futuro — somente após aprovação separada
1. **Preparar:** identificar todas as instalações V4, interromper edições e sincronizações automáticas em todos os dispositivos. Registrar versões e horário da janela; verificar que nenhum escritor antigo continua ativo. Não usar relógio como critério de resolução.
2. **Conciliar:** comparar todos os snapshots V4, revisar divergências e tombstones explicitamente, confirmar último envio de cada aparelho e congelar uma fonte consolidada. Ausência de réplica não constitui prova. Inventariar registros, valores em centavos por conta/categoria/data/tipo, saldos, configurações, histórico e categorias a revisar.
3. **Preservar:** exportar bytes V4 originais e seu SHA-256, cópia privada independente e checkpoint do Drive; checar referências e capacidade; ensaiar restauração em ambiente separado sem tocar na base produtiva. Não armazenar dados pessoais em GitHub ou homologação.
4. **Preparar conversão:** ensaio puro de migração preservando todo o legado, perfis de cartão apenas com aprovação individual; não inferir faturas antigas, limites ou pagamentos. Conferir igualdade dos inventários e conservação dos saldos. Se qualquer evidência divergir, abortar e manter V4.
5. **Ativar em janela controlada (futura implementação):** novo PR revisado e autorizado, verificar proteção da main/CI, escritor único e exclusão de clientes antigos; backup verificado antes de qualquer alteração, readback e comparação pós-gravação. Ensaios atuais não são mecanismo de produção. Antes de permitir novas gravações, verificar todos os gates desta lista.
6. **Pós-ativação:** confirmar saldo por conta, extrato, cartões/faturas, agenda, tarefas, Assessor, backups, sincronização por dois aparelhos, histórico, recarga e modo offline; observar erros/quarentena. Não liberar demais aparelhos até confirmar integridade.
7. **Abortar/reverter:** suspender escritores e sincronização; guardar V5 atual e todas as versões observadas, arquivos em quarentena e V4 original com hashes. Se não houve alterações V5 depois da migração, a recuperação do V4 original pode ser planejada em janela separada com evidência verificada e autorização. Se houve alterações, **não fazer downgrade automático**: preservar o V5 e reconciliar mudanças em ambiente separado (funcionalidades V5, faturas e alocações podem não ter representação V4). Somente após conferência e aprovação aplicar a estratégia de recuperação. Não sobrescrever backups nem apagar Drive.

## Riscos residuais e decisão
- Browser físico/PWA/Drive real e prova de atualização ainda pendentes; Web Locks obrigatório e cache depende do provedor entregar bytes esperados.
- Rascunhos são evidência local (30 cópias/256 mil caracteres), não sincronizam ou reaplicam automaticamente. Quota e armazenamento do navegador podem impedir novas gravações.
- Retenção sem poda: histórico cresce; 500 arquivos e 32 MiB são limites conservadores, não resolução definitiva. Necessária estratégia futura de compactação com preservação causal.
- Notificações nativas/vibração e migração controlada de dados reais não autorizadas nem realizadas.
- Cálculos validados em fixtures e invariantes; não houve conciliação de dados reais nem revisão externa independente.

**Decisão: NO-GO para produção. Candidato aprovado nos testes automatizados, condicionado aos gates físicos e autorização separada.**
