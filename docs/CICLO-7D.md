# VIDA+ 1.9.0 — 7D: integração e auditoria do candidato (homologação isolada)

Base: PR #37 integrado. Produção permanece 1.8.2 / V4. Gate de ativação V5 falso. O PR entrega o candidato integrado para homologação e não aprova a publicação ou a migração real. Não usa dados pessoais, arquivos Drive reais, credenciais ou armazenamento do aplicativo publicado.

## Entregáveis técnicos

- `www/js/vida-v5-runtime.mjs`: controlador único de revisão e persistência para operações de cartões, faturas, Assessor e ledger genérico. Somente namespace `vidaplus.homologacao.v5.`, separado de `vidaplus.v2`; base sintética V4 explícita; preparação 7A, regras 7B e motor 7C. Conserva campos desconhecidos e metadados, compara revisão e prévia canônica, valida invariantes, carimba alterações reais e rejeita gravação sem Web Locks. A confirmação do módulo 7A é independente da futura ativação real.
- Persistência: envelope de revisão, um write confirmado por operação, backup imutável SHA-256 anterior, releitura e tentativa de reversão somente se conteúdo ainda é o próprio candidato. Falha de quota, corrupção, concorrência ou falta de lock não confirma sucesso. Backups de homologação não são podados automaticamente; capacidade/retenção operacional deverá ser dimensionada antes da ativação.
- Sincronização simulada: transporte separado em `tools/vida-v5-transport.mjs` com CAS de revisão e histórico de ancestral comum. Mesclagem V5 de três vias por registro/tombstone, configurações e campos desconhecidos; sem LWW para conflitos. Mescla mudanças independentes e valida ledger/invariantes; concorrência sem ancestral ou alocações conflitantes são em quarentena. Escolhas local/remoto por conflito explícito, vinculadas ao digest remoto observado; gravação local pré-envio com backup e confirmação de recibo remoto antes de atualizar último sync. Falha no envio não declara sincronização concluída.
- V4 antigo: snapshot reconciliado idêntico ou formalmente reconhecido não é reenviado/sobrescrito. Desconhecido/alterado é guardado em quarentena com hash, prévia de edições/adições/exclusões explícitas, recuperação seletiva de registros legados e reconhecimento por confirmação separada. Não inferir exclusão por ID ausente. Registros vinculados/fechados são protegidos. Quarentena V5 sem solução semântica continua bloqueada, preservando as cópias.
- Recuperação: exportação de backup verificado, recuperação seletiva de registros legados V5 via o mesmo guard de edição e versão, e exportações de reversão V4/V5 verificadas, sem downgrade. Restore integral que altere faturas/links, reabertura e estorno continuam bloqueados; exigem procedimento específico aprovado.
- `tools/vida-v5-lab.html`: ambiente responsivo com seleção de dois dispositivos simulados, migração exclusivamente fictícia, cartões, faturas, associação do Assessor, segurança, backup, recuperação, quarentena e sincronização. Os laboratórios anteriores continuam executáveis. As confirmações de cartões/faturas passam pelo mesmo controlador persistente. Nenhum iframe, credencial, Google OAuth ou acesso à chave de produção. Servidor local loopback, lista de assets permitidos. Fora do deploy do Pages (somente www).

## Matriz de evidências

| Gate | Resultado |
| --- | --- |
| Regressões 7A–7C + núcleo/UI | 168 aprovados |
| Integração adicional | 19 aprovados (187 total) |
| Migração sintética, reload, backups, rollback export | Aprovado em storage controlado e DOM |
| Quota, revisão concorrente, ausência de locks, corrupção | Aprovado com falhas injetadas |
| Dois dispositivos, merge independente, disputa de mesmo registro, alocações incompatíveis, V4 offline, CAS e falha de envio | Aprovado no transporte local simulado |
| Edição/remoção, recuperação, preservação de vínculos e dados desconhecidos | Aprovado no controlador V5 |
| UI integrada | Aprovado em JSDOM; CSS responsivo definido, não verificado em navegador físico |
| Chromium local | Não executado: launcher disponível, binário Chromium ausente no ambiente |
| Google Drive V5 / OAuth real | **Pendente** — não foi usado Drive real; CAS do simulador não prova garantias do transporte Drive por arquivo/dispositivo |
| Integração com todas as rotas do aplicativo operacional V5 | **Pendente** — controlador é candidato fora do deploy; V4 permanece inalterado |
| PC, tablet, iPhone, Safari/PWA offline | **Pendente** — exige dispositivos reais ou ambiente apropriado |
| Publicação/migração de dados reais | **Bloqueada** |

Execute `npm test` ou `npm run test:runtime-v5`. Para homologação manual: `npm run preview:cards` e abrir http://127.0.0.1:8097/tools/vida-v5-lab.html no próprio computador, em contexto isolado. A migração do exemplo não lê dados do VIDA+ publicado.

## Bloqueadores antes de release 1.9.0

1. Implementar e homologar adaptador real Drive V5 com protocolo por arquivo/dispositivo e detecção de revisão/concorrência comprovada; não assumir a atomicidade CAS simulada no Drive. Usar pasta isolada e conta/dados de teste, sem sobrescrever V4.
2. Conectar o controlador às rotas efetivas de edição, importação, backup, restore, undo, Assessor e sync automático da aplicação candidata, preservando interface e comportamento legado; impedir caminhos diretos de escrita, inclusive abas antigas. Validar release sem publicar V5 ativo.
3. Homologar em PC, iPhone, tablet, Safari/PWA offline; verificar cotas/retenção, exportação e testes reais de OAuth/Drive em cópia, com usuário mantendo controle sobre aparelhos, autorização e dados. A ausência de binário Chromium impediu a verificação visual real neste executor.
4. Somente depois de CI e evidências acima, solicitar aprovação específica de versão e migração. Exportar backup privado, reconciliar V4 em todos os aparelhos, fechar abas antigas, atualizar todos, executar migração explícita e validar saldos/IDs, preservar recuperação V4 e exportação V5.

**Conclusão de auditoria:** fundação integrada e testada em homologação controlada; sem autorização técnica de publicar 1.9.0 ou migrar dados reais. A 7D não é considerada encerrada enquanto os bloqueadores externos e de integração operacional persistirem.
