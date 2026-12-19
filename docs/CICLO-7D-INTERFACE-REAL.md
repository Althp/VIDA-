# Ciclo 7D — interface operacional real em homologação (proposta 1.8.8)

## Escopo realizado

- `npm run preview:cards` e acesso local a `http://127.0.0.1:8097/tools/vida-v5-app.html`.
- O servidor gera a página a partir de `www/index.html` e utiliza os scripts reais de Tarefas e Agenda. Não é uma segunda implementação de formulários.
- Criação rápida/completa, edição, conclusão/reabertura e exclusão de tarefas, mais criação, edição e exclusão de eventos, usam a fronteira de comandos V5 em modo assíncrono. Desfazer de criação e conclusão de tarefas usa recibo vinculado à revisão original. Em V4 os callbacks continuam síncronos.
- Revisão explícita, modal bloqueado até a confirmação terminar, prevenção de duplo envio, bloqueio de revisão desatualizada, backup verificado antes da gravação e atualização da visão somente após retorno do controlador.
- Base fictícia própria sob `vidaplus.homologacao.v5.actual-ui.`, sem acesso ao armazenamento V4, sem OAuth, rede externa, notificações, timer, service worker ou módulos não portados. A flag só funciona na rota loopback de homologação; não está no HTML produtivo. Web Locks obrigatório (falha fechada).
- Sem alteração da versão de schema produtivo (4), ativação V5 desabilitada. Nenhuma cópia de dados reais foi utilizada.

## Evidências

- `npm test`: 87 núcleo + 28 interface + 96 V5 = 211 aprovados.
- Testes adicionais: cancelamento sem persistência, publicação somente após commit, undo por recibo, revisão obsoleta, duplicidade concorrente, isolamento de chaves.
- Chromium headless, 390×844, 768×1024 e 1440×900: tarefa rápida, cancelamento, edição, conclusão/desfazer, evento criado/editado, recarga, exclusões; revisão final 9 e 9 backups em cada contexto, apenas chaves da homologação e sem overflow/erros de página.
- Emulação não comprova Safari/iOS ou hardware físico.

## Gates pendentes

Formulários reais de Finanças e demais módulos, Assessor integral, importação/recuperação no mesmo shell e sincronização automática no mesmo controlador. OAuth e Drive reais em pasta apartada, testes físicos iPhone/tablet/PC, revisão e aprovação do proprietário continuam bloqueando promoção/migração. O laboratório anterior permanece disponível. Não mesclar nem ativar V5.
