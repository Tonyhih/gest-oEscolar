<script setup>
import { computed, onMounted, ref } from 'vue';
import { facturacao as recursoFacturacao } from '@/api/recursos/facturacao.js';
import { useAccao } from '@/composables/usePedido.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { textoSemFactura } from '@/util/facturacao.js';
import { data as fData, kz } from '@/util/formatar.js';
import { nomeDoMes } from '@/util/direccao.js';

// O que o director ainda tem de facturar: os pagamentos registados com a emissão parada, com o prazo da lei, e os meses pagos
// adiantados que já começaram (esses o PJschool factura sozinho; aqui só não se espera por ele).
const props = defineProps({ pagamentos: { type: Array, default: () => [] }, adiantamentos: { type: Array, default: () => [] }, totais: { type: Object, required: true },
  parada: { type: Boolean, default: false } });
const emit = defineEmits(['mudou', 'aluno']);
const accao = useAccao();
const SEM_FILA = { fila: false };
/** Onde foi pago, só para os que não o disseram numa escola com mais de um edifício. */
const estabelecimentos = ref([]);
const estabelecimento = ref('');
const semLugar = computed(() => props.pagamentos.some((p) => !p.estabelecimentoId));
onMounted(async () => {
  if (!semLugar.value) return;
  const { estabelecimentos: todos } = await recursoFacturacao.dadosFiscais().catch(() => ({ estabelecimentos: [] }));
  estabelecimentos.value = todos.filter((e) => e.activo && e.codigoAgt);
});
const pedeLugar = computed(() => semLugar.value && estabelecimentos.value.length > 1);
const pronto = (p) => Boolean(p.estabelecimentoId) || !pedeLugar.value || Boolean(estabelecimento.value);

const pedir = (p) => recursoFacturacao.facturarPagamento(p.pagamentoId, p.estabelecimentoId ? {} : { estabelecimento: estabelecimento.value || undefined }, undefined, SEM_FILA);
const quais = (numeros) => `${numeros.length === 1 ? 'Saiu a' : 'Saíram a'} ${numeros.join(' e a ')}.`;

async function facturar(p) {
  const r = await accao.correr(() => pedir(p));
  if (!r) return;
  accao.sucesso.value = quais(r.facturas);
  emit('mudou');
}
/** Um a um, para um pagamento com um problema não deixar os outros por facturar. */
async function facturarTodos() {
  const falhas = [];
  let feitos = 0;
  await accao.correr(async () => {
    for (const p of props.pagamentos.filter(pronto)) {
      try { await pedir(p); feitos += 1; } catch (e) { falhas.push(`Recibo ${p.recibo}: ${e.message}`); }
    }
  });
  accao.sucesso.value = feitos ? `${feitos === 1 ? '1 pagamento facturado' : `${feitos} pagamentos facturados`}.` : '';
  accao.erro.value = falhas.length ? new Error(falhas.join(' ')) : null;
  if (feitos) emit('mudou');
}
async function facturarMeses(a) {
  const r = await accao.correr(() => recursoFacturacao.facturarMeses(a.id, {}, undefined, SEM_FILA));
  if (!r) return;
  accao.sucesso.value = quais(r.meses.map((m) => m.factura));
  emit('mudou');
}
</script>

<template>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <section v-if="pagamentos.length" class="card shadow-sm mb-3" aria-labelledby="t-por-facturar" data-por-facturar>
    <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
      <h2 id="t-por-facturar" class="h6 mb-0">Pagamentos por facturar ({{ totais.porFacturar }}, {{ kz(totais.valorPorFacturar) }})</h2>
      <button v-if="pagamentos.length > 1" type="button" class="btn btn-sm btn-primary" :disabled="parada || accao.ocupado.value || !pagamentos.some(pronto)" data-facturar-todos @click="facturarTodos">
        Facturar os {{ pagamentos.length }}</button>
    </div>
    <div class="card-body small pb-0">
      <p>A lei dá 5 dias úteis para facturar um pagamento. A factura leva a data de hoje e diz em que dia se pagou.
        <strong v-if="parada">Agora a emissão está parada: factura-se quando ela voltar.</strong></p>
      <div v-if="pedeLugar" class="mb-3"><label class="form-label mb-0" for="pf-lugar">Onde foram pagos os que não o dizem</label>
        <select id="pf-lugar" v-model="estabelecimento" class="form-select form-select-sm">
          <option value="" disabled>Escolha…</option>
          <option v-for="e in estabelecimentos" :key="e.id" :value="e.id">{{ e.nome }}</option>
        </select></div>
    </div>
    <ul class="list-group list-group-flush small">
      <li v-for="p in pagamentos" :key="p.pagamentoId" class="list-group-item d-flex flex-wrap justify-content-between align-items-start gap-2">
        <span>Recibo {{ p.recibo }} · {{ fData(p.data) }} · {{ p.alunoNome }} · {{ kz(p.total) }}
          <span class="badge ms-1" :class="p.foraDoPrazo ? 'text-bg-danger' : 'text-bg-light border'" data-prazo>{{ p.foraDoPrazo ? `o prazo era ${fData(p.limite)}` : `até ${fData(p.limite)}` }}</span>
          <span class="d-block text-body-secondary">{{ textoSemFactura(p) }}</span></span>
        <span class="d-flex flex-wrap gap-2">
          <button type="button" class="btn btn-sm btn-outline-secondary" @click="emit('aluno', p.alunoId)">Ver o aluno</button>
          <button type="button" class="btn btn-sm btn-outline-primary" :aria-label="`Facturar o recibo ${p.recibo}`" :disabled="parada || accao.ocupado.value || !pronto(p)" @click="facturar(p)">Facturar</button>
        </span>
      </li>
    </ul>
    <p v-if="totais.porFacturar > pagamentos.length" class="card-footer small mb-0">Mostram-se {{ pagamentos.length }} de {{ totais.porFacturar }}.</p>
  </section>

  <section v-if="adiantamentos.length" class="card shadow-sm mb-3" aria-labelledby="t-adiantamentos" data-adiantamentos>
    <div class="card-header"><h2 id="t-adiantamentos" class="h6 mb-0">Meses pagos adiantados que já começaram ({{ totais.adiantamentos }})</h2></div>
    <div class="card-body small pb-0"><p>O PJschool factura cada mês quando ele começa e abate-o na factura de adiantamento com uma nota de crédito. Se algum ficar aqui mais de um dia, facture-o.</p></div>
    <ul class="list-group list-group-flush small">
      <li v-for="a in adiantamentos" :key="a.id" class="list-group-item d-flex flex-wrap justify-content-between align-items-start gap-2">
        <span>{{ a.numero }} · {{ a.alunoNome }} · {{ a.meses.map(nomeDoMes).join(', ') }}</span>
        <span class="d-flex flex-wrap gap-2">
          <button type="button" class="btn btn-sm btn-outline-secondary" @click="emit('aluno', a.alunoId)">Ver o aluno</button>
          <button type="button" class="btn btn-sm btn-outline-primary" :aria-label="`Facturar os meses da ${a.numero}`" :disabled="parada || accao.ocupado.value" @click="facturarMeses(a)">Facturar</button>
        </span>
      </li>
    </ul>
    <p v-if="totais.adiantamentos > adiantamentos.length" class="card-footer small mb-0">Mostram-se {{ adiantamentos.length }} de {{ totais.adiantamentos }}.</p>
  </section>
</template>
