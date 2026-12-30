<script setup>
import { computed } from 'vue';
import { comunicados as recurso } from '@/api/recursos/comunicados.js';
import { usePedido } from '@/composables/usePedido.js';
import ListaComunicados from '@/components/ListaComunicados.vue';

// Comunicados da direcção no início da equipa. A equipa tem «comunicados.ver»: GET /portal/comunicados
// devolve-lhe os comunicados de escola inteira. Mostra-se só quando há algum, para não encher o início.
const feed = usePedido(() => recurso.doPortal(), { inicial: { naoLidos: 0, comunicados: [] } });
const lista = computed(() => feed.dados.value?.comunicados ?? []);

async function marcar({ ids, confirmar }) {
  const corpo = { ...(ids.length ? { comunicados: ids } : {}), confirmar };
  try {
    // Sem fila offline: marcar como lido não precisa de ser reenviado mais tarde (como os avisos da equipa).
    feed.dados.value = await recurso.marcarLidos(corpo, undefined, { fila: false });
  } catch { /* sem rede: fica como está e pode marcar-se depois */ }
}
</script>

<template>
  <section v-if="lista.length" class="mb-4">
    <ListaComunicados :comunicados="lista" :carregando="feed.carregando.value"
                      titulo="Comunicados da direcção" @marcar="marcar" />
  </section>
</template>
