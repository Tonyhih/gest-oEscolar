import { inject, ref } from 'vue';

export const APLICACAO_ESCONDIDA = Symbol('aplicação escondida');

/**
 * true enquanto o ecrã do PIN esconde a aplicação (components/AreaProtegida.vue). Quem põe conteúdo fora da
 * aplicação, com <Teleport to="body">, desliga-o com isto: <Teleport to="body" :disabled="escondida">. O conteúdo
 * volta para dentro da página, que está fora do documento, em vez de ficar no HTML com o PIN pedido.
 */
export const useAplicacaoEscondida = () => inject(APLICACAO_ESCONDIDA, ref(false));
