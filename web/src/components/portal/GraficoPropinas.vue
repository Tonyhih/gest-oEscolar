<script setup>
import { computed } from 'vue';
import { kz } from '@/util/formatar.js';
import { partesPropinas } from '@/util/portal.js';

// Uma barra com o que está pago, em atraso e por vencer no ano, e os valores por baixo.
const props = defineProps({ totais: { type: Object, required: true } }); // financas.totais: { pago, emAtraso, pendente }
const dados = computed(() => partesPropinas(props.totais));
</script>

<template>
  <p v-if="!dados.total" class="small text-body-secondary mb-0">Ainda não há propinas registadas.</p>
  <div v-else data-grafico-propinas>
    <div class="barra-propinas" role="img"
         :aria-label="dados.partes.filter((p) => p.valor).map((p) => `${p.texto}: ${kz(p.valor)}`).join(', ')">
      <span v-for="p in dados.partes.filter((x) => x.valor)" :key="p.id" class="parte" :class="p.id"
            :style="{ flexGrow: p.parte }" :title="`${p.texto}: ${kz(p.valor)}`"></span>
    </div>
    <ul class="list-unstyled mb-0 mt-3 small vstack gap-1">
      <li v-for="p in dados.partes" :key="p.id" class="d-flex justify-content-between gap-2">
        <span><span class="marca" :class="p.id"></span>{{ p.texto }}</span>
        <strong :class="{ 'text-danger': p.id === 'atraso' && p.valor > 0 }">{{ kz(p.valor) }}</strong>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.barra-propinas { display: flex; gap: 2px; height: 0.9rem; border-radius: 0.45rem; overflow: hidden; background: var(--bs-tertiary-bg); }
.parte { flex-basis: 0; min-width: 4px; }
.pago { background: #198754; }
.atraso { background: #dc3545; }
.porVencer { background: #adb5bd; }
.marca { display: inline-block; width: 0.7rem; height: 0.7rem; border-radius: 3px; margin-right: 0.4rem; vertical-align: -0.05rem; }
</style>
