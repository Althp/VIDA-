# VIDA+ 1.9.0 — Etapa 7B: cadastro e limites (homologação isolada)

Base: PR #35, fundação V5. O aplicativo publicado permanece em 1.8.2 / V4. Nenhuma migração, acesso ao Drive, alteração de armazenamento ou nova rota operacional é habilitada neste PR.

## Implementação
- Serviço puro `www/js/cards-v5.mjs`: cadastro de conta credit nova (saldo inicial devedor explícito e confirmado) ou associação à conta credit existente por ID, sem editar nome/saldo/histórico da conta. Identificação adicional, bandeira e últimos quatro dígitos opcionais; nenhum PAN, CVV, senha ou acesso bancário.
- Metadados do perfil, termos revisionados por competência, arquivamento/reativação sem exclusão e ajustes de limite positivos/negativos com motivo, vigência e reversão por registro compensatório de limite (não financeiro). IDs estáveis, tombstones protegidos, carimbos de alteração e validação V5/inventário antes de confirmar.
- Limite desconhecido é null, distinto de zero. Saldo financeiro até a data e compromisso integral separados; estimativa usa o saldo integral de accountBalance (inclusive parcelas futuras e demais lançamentos registrados, incluindo transferências programadas), ajustes vigentes e piso zero no usado. Disponível pode ficar negativo. Pagamentos já registrados reduzem a obrigação por transferência; não há lançamento novo. Valor informado pelo emissor pode ser comparado sem alterar dados. Limite não entra em caixa bancário.
- Revisões são append-only. Configuração inicial não retroage a ciclo já ultrapassado pelo corte; novas revisões exigem competência posterior ao ciclo corrente, à última revisão e às faturas materializadas. Em caso de limite/regras que precisariam mudar no ciclo vigente, o serviço não sobrescreve configuração anterior: exige ajuste de estimativa separado ou revisão futura. Vigência intramês e transição de ciclos detalhada ficam para motor/integração. Datas civis e vencimento depois do fechamento validados inclusive nos meses curtos.
- Prévia e confirmação explícita verificam base e resultado canônicos; alterações concorrentes invalidam prévia. Validação de gastos em arquivados bloqueia despesas e transferências de saída novas; pagamentos recebidos pelo cartão permanecem permitidos. O guard é disponibilizado em módulo (a conexão a todas as rotas genéricas V5 é gate de 7C/7D).
- Interface responsiva em `tools/cards-lab.html`: listagem de ativos/arquivados, associação de contas, criação, edição, revisão, ajuste/reversão, prévia, cancelamento, confirmação, comparação e histórico. Dados fictícios somente em memória; recarregar descarta alterações. Sem acesso a storage real, import, export, Drive, rede externa ou autenticação; não é publicada no Pages (deploy empacota somente www).

## Como homologar
`npm run preview:cards` e abrir **http://127.0.0.1:8097/tools/cards-lab.html** no mesmo computador. Servidor local restrito a arquivos de homologação e loopback. `npm run test:cards-v5` executa testes específicos; `npm test` preserva toda a suíte.

Exemplo sintético: limite R$ 5.000, compra R$ 1.200 em 3x -> usado R$ 1.200, disponível R$ 3.800. Pagamento de R$ 300 -> usado R$ 900, disponível R$ 4.100, sem despesa adicional. Pagamento futuro já registrado é refletido na estimativa integral conforme fórmula aprovada; a liberação real pelo emissor pode ocorrer em data diferente.

## Gates ainda obrigatórios
- 15 novos testes específicos, incluindo fluxo DOM de homologação, e 132 regressões existentes (147 locais). Testes físicos no iPhone/tablet/PC continuam pendentes; a interface não foi homologada em dispositivos reais.
- Integrar motor P11.3, projeções, proteção de lançamentos, vínculo manual de compras e pagamentos e conciliação sem duplicidade; dívida inicial de conta legada apenas indicada como pendente, não convertida automaticamente em fatura.
- Integrar e validar todas as rotas V5 de persistência, sync, recuperação, quarentena e locks com dados fictícios/cópia; revisão/CI, teste offline e OAuth real. Migração e UI operacional somente após autorização explícita e aprovação 7D. Não considerar este PR uma publicação 1.9.0.
