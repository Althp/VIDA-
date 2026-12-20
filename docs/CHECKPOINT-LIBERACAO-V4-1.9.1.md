# VIDA+ 1.9.1 Aurora — checkpoint de liberação V4

Data: 20/12/2026. Candidato: main 14b7a4d23eb0b600fee6130f26a8e5d1081502ca (PR #47 integrado).

## Autorização e escopo

O proprietário autorizou avançar com a liberação 1.9.1 Aurora em produção, mantendo V4, preservando dados e respeitando os critérios de segurança, com migração V5 desativada. Autorização é de avanço condicionado aos critérios; não constitui confirmação física nem autorização para contornar a política. Não foram acessados dados reais.

## Evidências verificadas

- Blob de pacote, lock, core, worker, CSS, main.js, schema e testes principais iguais ao conteúdo da main.
- Novo `npm test`: 93/93 smoke, 30/30 UI, 217/217 módulos; `node --test tools/v4-publication-preflight.mjs`: 5/5; total 345/345.
- Ensaio 1.8.5 → 1.9.1 V4 preservou coleções, metadados, centavos, exclusões, backup e leitura da versão anterior. Mesclagem sintética e bloqueio de bases futuras/corrompidas aprovados. Worker falha fechado em instalação parcial e preserva namespaces de outros aplicativos.
- GitHub Pages run 50692356135: testes aprovados, job deploy skipped. Última versão publicada identificada no protocolo: 1.8.5, corroborada pelo relato do proprietário.
- `release-policy.json`: prepared, activeSchema 4, activationEnabled false, distributionAuthorized false, physicalChecksConfirmed false. Gate em main retornou bloqueado.

## Pendências reais antes do GO

1. Candidato final em Safari/iPhone/PWA: atualização sem perda de dados/rascunhos, fechar/reabrir, offline/reconexão e interface; outro aparelho/navegador.
2. Sincronização Drive com base fictícia: OAuth, dois dispositivos, edição/exclusão, conflito, falha de rede e expiração; confirmar capacidade e retenção.
3. Backup privado atual, leitura/restauração comprovada sem substituir base produtiva, paridade crítica e registro da evidência sem revelar dados pessoais. Testes anteriores de outras versões não demonstram o candidato 1.9.1; prévia visual Aurora desativa Drive/worker e não prova atualização real.

## Decisão

NO-GO enquanto faltar evidência física; manter produção 1.8.5 e política preparada intacta. Quando evidências forem confirmadas, registrar no PR próprio de autorização de distribuição, validar CI, publicar exclusivamente V4, verificar deploy e versão remota, e monitorar o rollout. Não limpar armazenamento nem reinstalar a PWA para tentar atualizar. Qualquer falha crítica interrompe o rollout, preserva cópias e exige correção controlada. V5 permanece desativada e exige autorização independente.
