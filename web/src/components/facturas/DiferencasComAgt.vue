<script setup>
import { computed } from 'vue';
import { facturacao as recursoFacturacao } from '@/api/recursos/facturacao.js';
import { useAccao } from '@/composables/usePedido.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import FacturasRecusadas from '@/components/facturas/FacturasRecusadas.vue';
import { DIFERENCAS } from '@/util/facturacao.js';
import { data as fData, dataHora, kz } from '@/util/formatar.js';

// O que a comparação de todos os dias com a AGT encontrou. Se a diferença desaparecer, sai daqui sozinha.
// Uma factura recusada pelo encarregado não basta ver: tem o seu próprio caminho (FacturasRecusadas).
const props = defineProps({ diferencas: { type: Array, default: () => [] }, conferencia: { type: Object, default: null } });
const emit = defineEmits(['mudou', 'aluno']);
const accao = useAccao();
const recusadas = computed(() => props.diferencas.filter((d) => d.tipo === 'comprador'));
const outras = computed(() => props.diferencas.filter((d) => d.tipo !== 'comprador'));
async function vista(d) {
  if (await accao.correr(() => recursoFacturacao.marcarDiferencaVista(d.id, {}, undefined, { fila: false }))) emit('mudou');
}
</script>

<template>
  <MensagemAccao :erro="accao.erro.value" />
  <FacturasRecusadas :recusadas="recusadas" @mudou="emit('mudou')" @aluno="emit('aluno', $event)" />
  <section v-if="outras.length" class="card shadow-sm mb-3" aria-labelledby="t-diferencas" data-diferencas>
    <div class="card-header"><h2 id="t-diferencas" class="h6 mb-0">Diferenças entre a AGT e o PJschool</h2></div>
    <ul class="list-group list-group-flush small">
      <li v-for="d in outras" :key="d.id" class="list-group-item d-flex flex-wrap justify-content-between align-items-start gap-2">
        <span><strong>{{ d.numero }}</strong> · {{ DIFERENCAS[d.tipo].titulo }}
          <span class="d-block text-body-secondary">{{ fData(d.dia) }}<template v-if="d.alunoNome"> · {{ d.alunoNome }}</template><template v-if="d.total !== null"> · {{ kz(d.total) }}</template>
            <template v-if="d.tipo === 'valor' || d.total === null"> · na AGT, {{ kz(d.totalAgt) }}</template></span>
          <span class="d-block">{{ DIFERENCAS[d.tipo].texto }}</span></span>
        <span class="d-flex flex-wrap gap-2">
          <button v-if="d.alunoId" type="button" class="btn btn-sm btn-outline-secondary" @click="emit('aluno', d.alunoId)">Ver o aluno</button>
          <button type="button" class="btn btn-sm btn-outline-primary" :aria-label="`Já vi a diferença da ${d.numero}`" :disabled="accao.ocupado.value" @click="vista(d)">Já vi</button>
        </span>
      </li>
    </ul>
  </section>
  <p v-if="conferencia" class="small text-body-secondary" data-conferencia>
    Última comparação com a AGT: as facturas de {{ fData(conferencia.dia) }}, feita em {{ dataHora(conferencia.feitaEm) }}.</p>
</template>
