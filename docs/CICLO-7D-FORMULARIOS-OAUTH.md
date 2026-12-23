# Ciclo 7D — Fronteira de formulários e OAuth de homologação (1.8.6, proposta)
Data: 19/12/2026. Incremento do PR #41, não é a versão 1.9.0 nem autorização de migração.

## Entregue
- O formulário real de lançamento V4 e a revisão financeira real do Assessor usam `transaction-form-plan.js` para preparar comandos e linhas de lançamento sem persistir. O mesmo planejador é exercitado no candidato V5, inclusive parcelas em centavos, edição/exclusão por grupo e pagamento como transferência. A gravação V4 ainda usa o mecanismo existente; não se conecta ao runtime V5 em produção.
- `createV5FormController`: lote atômico para coleções legadas, revisão exibida obrigatória, prévia opaca, confirmação explícita de uso único, inversão somente na revisão confirmada e guard de faturas/backup do runtime. A tela candidata de lançamentos usa essa fronteira e a tela do Assessor pode registrar pagamento fictício antes da associação explícita a uma fatura.
- Central de segurança candidata: importação genérica V5 com prévia e confirmação, recuperação seletiva existente e consulta de retenção. A importação não substitui metadados, cartões nem faturas; V4 é rejeitado. Nenhum dado real deve ser importado no laboratório.
- Agendamento V5 opt-in, 60 s, somente em primeiro plano, online e com autorização válida; sem concorrência com outra sincronização ou operação manual. No laboratório está restrito à Central de segurança sem arquivo selecionado, para não interromper um formulário. Qualquer falha ou resultado incerto pausa novas tentativas até revisão explícita; não solicita login automaticamente.
- Rota OAuth exclusiva de laboratório, token em memória, escopo drive.file. Criação de pasta com nome e marcador privados de homologação, revalidação antes de listar/enviar e recusa de pasta não reconhecida. Cada pasta tem seu próprio namespace local, separado da simulação e da produção. Nenhum token enviado ao repositório.
- Retenção conservadora: zero exclusões. Aviso a partir de 400 snapshots e bloqueio antes de adicionar ao atingir 500 arquivos observados. É limite de observação, não um CAS global: uploads concorrentes podem ultrapassá-lo; próxima operação bloqueia. Não remove snapshot, ancestral ou backup. Uma futura compactação requer checkpoint autenticado por todos os dispositivos, prova de ancestralidade, exportação verificada, validação de recuperação e aprovação específica.

## Como homologar com Drive real (pendente)
1. Executar `npm ci` e `npm run preview:cards`. A rota local `http://127.0.0.1:8097/tools/vida-v5-oauth.html` é apenas de teste, não pertence ao deploy em www/. O servidor começa em loopback e não publica a aplicação na rede.
2. Criar um Client ID OAuth web exclusivo de teste, autorizar a origem correspondente, habilitar Drive API e cadastrar a conta de teste conforme configuração do Google Cloud. Não usar credenciais ou pastas de produção.
3. Usar o botão de autorização no navegador. Deixar o ID de pasta vazio para criar pasta exclusiva. Para outro aparelho usar o ID compartilhado da mesma pasta de teste e escolher identificadores distintos (A, B e C). Não usar o mesmo identificador em dois aparelhos concorrentes.
4. Migrar a amostra fictícia em cada ambiente. Criar, editar, excluir, desfazer e registrar pagamento; verificar mesclagem, conflito, expiração, falha de rede, backup e recuperação. Confirmar snapshot com leitura de volta. Testar agendador apenas com Central aberta. Nunca usar dados reais.
5. Para iPhone/tablet físicos, preparar uma origem HTTPS separada e aprovada que sirva apenas os recursos do laboratório; o servidor local não está exposto a outros aparelhos. Cadastrar essa origem no OAuth de teste e repetir a matriz. Não publicar o laboratório na URL de produção.
6. Para renovar o token após expirar, recarregar o laboratório e autorizar novamente. A pasta permanece a mesma se o ID for informado e verificado.

## Evidências
- npm test: 86/86 núcleo, 28/28 interface e 87/87 V5 (201 aprovados). Inclui lote multi-coleção, prévia obsoleta, confirmação repetida, rollback de lote inválido, undo obsoleto, scheduler, marcador de pasta, token expirado, limite de retenção e planejadores compartilhados.
- Chromium headless (viewports 390×844, 768×1024, 1440×900): migração da amostra, criação/desfazer, pagamento fictício e abertura da Central verificados; largura documento = viewport, sem erros de página/rede e chave V4 ausente em todas as sessões.
- Sem login Google real, sem upload real, sem teste físico iOS/Safari, sem homologação cross-device real. Os testes HTTP continuam simulados. O CI remoto deve ser verificado separadamente.

## Bloqueadores restantes
- A adaptação de todos os formulários reais (agenda, tarefas, contas, categorias, metas, recorrência, fechamentos, etc.), chat genérico, importação, restauração, desfazer, timer e efeitos nativos da aplicação publicada a transações assíncronas V5 não está concluída. O compartilhamento do planejador de lançamentos e da revisão financeira é um primeiro corte, não substitui o restante.
- OAuth e aparelhos físicos, segurança do checkpoint/compactação de histórico e decisão de promoção do proprietário.
- `DB_VERSION=4` e `V5_ACTIVATION_ENABLED=false` continuam obrigatórios. Nenhum merge, deploy ou migração real autorizado pelo agente.
