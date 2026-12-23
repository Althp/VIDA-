# Ciclo 7D — Central de segurança, importação, recuperação e retenção (1.8.11)

## Implementação no candidato
A Central de segurança está disponível no cabeçalho do shell real de homologação, em `http://127.0.0.1:8097/tools/vida-v5-app.html` (`npm run preview:cards`). Usa o mesmo controlador V5, mutex, revisão e base fictícia de Finanças, Agenda, Tarefas e Assessor. Nenhum acesso ao armazenamento V4 produtivo.

- Importação seletiva de JSON V4/V5 fictício de até 5 MiB, validando schema, IDs, inventário e referências. V4 é apenas fonte de registros, nunca downgrade ou ativação de migração.
- Antes/depois por registro, lista paginada, filtro por coleção, distinção de novos, conflitos e recuperação de exclusão. Nada pré-selecionado. Registros iguais são ignorados; ausências no arquivo não deletam registros existentes. Configurações, metadados, tombstones remotos e coleções especializadas não são substituídos.
- Seleção aplicada como lote do controlador de formulários, com prévia revisada, backup verificado, bloqueio de concorrência e revisão obsoleta. Cancelamento e falha deixam a base intacta. Grupo parcelado deve ser completo e todas as parcelas alteradas escolhidas; rejeita grupo divergente. Contas/movimentações de cartão e mensagens com ação executável são protegidas contra importação genérica; preserve essas evidências pelo arquivo integral e revise pelos fluxos especializados.
- Recuperação usa o mesmo selecionador após leitura e verificação SHA-256 de backup. Registros excluídos só voltam por escolha explícita. Quarentena pode ser exportada e inspecionada sem reconhecimento, exclusão ou alteração do snapshot original; conteúdo inválido não pode ser aplicado.
- Backup manual deduplica por conteúdo, verifica a gravação, coordena revisão com demais operações. Exportação da base atual V5, JSON individual de backup, V4 original verificado (sem downgrade) e arquivo integral dos snapshots **referenciados**, contendo envelope, digest, bytes originais e digest de cada referência, incluindo migração, quarentena e legados reconhecidos. Arquivo de evidências não é importação integral automática.

## Política segura de retenção
- Manter todas as referências imutáveis; nenhuma coleta automática, expiração ou remoção. Se houver referência ausente/corrompida, exportação integral é bloqueada e cópias válidas continuam exportáveis individualmente.
- Exibir contagem, SHA-256 por referência, integridade, estimativa UTF-16 de armazenamento referenciado (inclui envelope; não mede quota real do navegador nem órfãos de tentativas interrompidas). Alerta em 3 MiB estimados; quota/falha de armazenamento mantém operação bloqueada sem excluir nada para abrir espaço. Exportação deve ser guardada fora do navegador; não há verificação independente de que o usuário arquivou a cópia.
- Drive: política já implementada e testada mantém toda cadeia, alerta em 400, bloqueia novos envios em 500 snapshots e não apaga arquivos. Central informa a política, não consulta contagem real enquanto desconectada. Checkpoint auditável, cópia externa verificada e reconciliação continuam pré-condições para qualquer futura remoção segura; sem pruner destrutivo. Não ativar sync ou migração. 

## Evidências
- `npm test`: 87 núcleo + 28 interface + 107 V5 = 222 aprovados.
- Novos testes: seleção de conflito e preservação local, origem V4 sem downgrade, seleção parcelada incompleta rejeitada, crédito/histórico executável protegido, deduplicação e SHA-256 de cópias, corrupção impede exportação integral, backup com revisão/concorrência, JSON inválido sem alteração.
- Chromium headless 390×844, 768×1024 e 1440×900: criação de tarefa, backup manual, edição, recuperação da versão antiga, importação cancelada e depois apenas novo registro escolhido, preservação dos registros locais, JSON inválido, arquivo integral baixado e todos os hashes comparados, V4 original baixado sem downgrade e recarga. Revisão 7, 6 backups, somente chaves de homologação, sem erros de página/overflow/rede externa. Regressão das interfaces anteriores na mesma configuração.
- Script opcional reproduzível: `node tools/vida-v5-security-browser-test.mjs` com servidor local e Playwright/Chromium instalados à parte (configuração em [CICLO-7D-FINANCAS-REAIS.md](CICLO-7D-FINANCAS-REAIS.md)).

## Gates pendentes
Recuperação especializada de vínculos/coleções de cartão permanece protegida e requer reconciliação específica; material íntegro foi preservado e exportável. Preferências completas, sincronização automática no mesmo shell, OAuth/Drive real (incluindo recuperação/reconciliação remota) em pasta de homologação, e validação física de iPhone/tablet/PC continuam pendentes. Produção schema 4, ativação V5 falsa. Sem merge, deploy ou promoção.

## Candidato 1.8.15 — recuperação e retenção
- Auditoria de migração V4/V5 verifica inventário, saldos e projeção integral; réplicas divergentes não podem ser declaradas conciliadas apenas por identificação.
- Exportação de arquivo completo exige ensaio de recuperação em memória isolada; verifica SHA-256, referências, bytes originais e rollback. Permite baixar V4 e V5 recuperados sem sobrescrever base ativa. A recuperação seletiva existente continua disponível.
- Checkpoint Drive independente inclui os arquivos V4 e V5, bytes exatos, hashes, ancestralidade e cabeças. Duas leituras devem coincidir; alterações simultâneas interrompem a exportação. Limite de 32 MiB; não autoriza poda. Aviso aos 400 arquivos e bloqueio aos 500 permanecem; retenção remota automática e compactação não implementadas.
- Quarentena V4 apresenta diferenças explícitas vinculadas ao digest e revisão; confirmação mantém dados locais V5 e arquiva evidência V4. Não escreve na base V4.
- Testes: 87 smoke, 28 interface e 132 Node (247). Não substituem teste em iPhone/Safari com OAuth e Drive reais. A paridade completa da interface legada (incluindo página inicial, busca global, preferências e notificações nativas) ainda não está comprovada. Produção permanece V4; migração e merge proibidos.
