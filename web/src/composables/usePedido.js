import { getCurrentInstance, onBeforeUnmount, ref } from 'vue';

/**
 * Estado de um pedido à API para os ecrãs: carregando, erro e dados.
 *   const { dados, carregando, erro, executar } = usePedido(() => api.get('/turmas'));
 */
export function usePedido(fn, { inicial = null, imediato = true } = {}) {
  const dados = ref(inicial);
  const carregando = ref(false);
  const erro = ref(null);

  let executar = async (...args) => {
    carregando.value = true;
    erro.value = null;
    try {
      dados.value = await fn(...args);
      return dados.value;
    } catch (e) {
      erro.value = e;
      return undefined;
    } finally {
      carregando.value = false;
    }
  }

  if (imediato) executar();
  // Modo sem internet: quando a rede volta ou a fila é enviada, os dados mostrados actualizam-se sozinhos
  if (getCurrentInstance() && typeof window !== 'undefined') {
    let usado = imediato;
    const original = executar;
    executar = (...args) => { usado = true; return original(...args); };
    const actualizar = () => { if (usado && !carregando.value) original(); };
    window.addEventListener('pjschool:sincronizado', actualizar);
    window.addEventListener('pjschool:ligacao', actualizar);
    onBeforeUnmount(() => {
      window.removeEventListener('pjschool:sincronizado', actualizar);
      window.removeEventListener('pjschool:ligacao', actualizar);
    });
  }
  return { dados, carregando, erro, executar };
}

/**
 * Estado de uma acção (gravar, publicar...): a ocupado, erro e mensagem de sucesso.
 */
export function useAccao() {
  const ocupado = ref(false);
  const erro = ref(null);
  const sucesso = ref('');

  async function correr(fn, mensagemSucesso = '') {
    ocupado.value = true;
    erro.value = null;
    sucesso.value = '';
    try {
      const r = await fn();
      sucesso.value = mensagemSucesso;
      return r;
    } catch (e) {
      // Sem internet: o registo ficou na fila do telemóvel (não é um erro)
      if (e?.codigo === 'PENDENTE') sucesso.value = e.message;
      else erro.value = e;
      return undefined;
    } finally {
      ocupado.value = false;
    }
  }
  return { ocupado, erro, sucesso, correr };
}
