<script setup>
import { computed, nextTick, provide, watch } from 'vue';
import { APLICACAO_ESCONDIDA } from '@/composables/useAplicacaoEscondida.js';

// O que só se pode ver depois do PIN (App.vue). Enquanto `escondida`, o conteúdo não está no documento:
//  - ao abrir, nem chega a montar-se (não pede dados à API nem lê os guardados no aparelho);
//  - a meio do uso, sai do documento mas fica vivo (KeepAlive) e volta como estava, com o que se escrevia.
const props = defineProps({ escondida: { type: Boolean, required: true } });

// O KeepAlive guarda componentes, não elementos soltos: este só mostra o que recebe
const Conteudo = { name: 'ConteudoProtegido', setup: (_, { slots }) => () => slots.default?.() };

provide(APLICACAO_ESCONDIDA, computed(() => props.escondida));

// Sem o conteúdo, a página fica curta e o browser volta ao topo: repõe-se o sítio onde a pessoa estava
let altura = 0;
watch(() => props.escondida, async (escondida) => {
  if (escondida) { altura = window.scrollY; return; }
  await nextTick();
  if (altura) window.scrollTo(0, altura);
});
</script>

<template>
  <KeepAlive><Conteudo v-if="!escondida"><slot /></Conteudo></KeepAlive>
</template>
