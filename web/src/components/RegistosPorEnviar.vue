<script setup>
// Na própria página: o que foi registado aqui sem internet e ainda está neste telemóvel (por enviar ou recusado).
// A lista completa, com «Enviar agora», «Tentar de novo» e «Apagar», está no aviso do topo.
import { usePorEnviar } from '@/offline/porEnviar.js';

const props = defineProps({
  /** Caminhos da API desta página (prefixos), por exemplo [`/turmas/${id}`]. */
  caminhos: { type: Array, required: true },
  /** Filtro opcional (por exemplo, as matrículas desta turma). */
  filtro: { type: Function, default: null },
});
const { itens } = usePorEnviar(() => props.caminhos, (i) => !props.filtro || props.filtro(i));
defineExpose({ itens });

const quando = (ms) => new Date(ms).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
</script>

<template>
  <div v-if="itens.length" class="registos-por-enviar alert alert-info py-2 px-3 small" role="status" data-por-enviar>
    <strong>Guardado neste telemóvel, por enviar:</strong>
    <ul class="list-unstyled mb-0 mt-1">
      <li v-for="i in itens" :key="i.id">
        {{ i.descricao }} <span class="text-body-secondary">· {{ quando(i.criadoEm) }}</span>
        <span v-if="i.estado === 'erro'" class="badge text-bg-danger ms-1">Recusado</span>
        <span v-else class="badge text-bg-light ms-1">Por enviar</span>
        <div v-if="i.erro" class="text-danger">{{ i.erro }}</div>
      </li>
    </ul>
    <div class="text-body-secondary mt-1">É enviado sozinho quando houver internet. A lista completa está no aviso do topo.</div>
  </div>
</template>
