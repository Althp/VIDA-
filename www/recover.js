'use strict';
// Intentionally outside the application shell: legacy workers do not intercept this path.
const button = document.getElementById('check');
const status = document.getElementById('status');
button.addEventListener('click', async () => {
  if (!('serviceWorker' in navigator)) {
    status.textContent = 'Este navegador não permite verificar o PWA. Abra o endereço no Safari.';
    return;
  }
  button.disabled = true;
  status.textContent = 'Verificando versão disponível…';
  try {
    const reg = await navigator.serviceWorker.register('sw.js', {updateViaCache:'none'});
    await reg.update();
    if (reg.waiting) {
      status.textContent = 'Atualização pronta. Feche todas as janelas do VIDA+ antes de reabrir.';
    } else if (reg.installing) {
      status.textContent = 'Baixando a atualização. Aguarde e verifique novamente.';
    } else {
      status.textContent = 'Verificação concluída. Abra o VIDA+; se a falha continuar, feche todas as janelas e tente novamente.';
    }
  } catch (_) {
    status.textContent = 'Não foi possível verificar. Confira a internet e tente novamente. Seus dados não foram apagados por esta página.';
  } finally {
    button.disabled = false;
  }
});
