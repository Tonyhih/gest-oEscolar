<script setup>
import { computed } from 'vue';
import { facturacao as recursoFacturacao } from '@/api/recursos/facturacao.js';
import { useAccao } from '@/composables/usePedido.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { nomeSerie } from '@/util/facturacao.js';
import { vRotulos } from '@/directivas/rotulos.js';

// As séries que a escola tem e as que pediu à AGT. As primeiras pede-as o director, e é com isso que a escola passa a facturar;
// as seguintes, incluindo as do ano novo, pedem-se sozinhas.
const props = defineProps({ series: { type: Array, default: () => [] }, pedidos: { type: Array, default: () => [] }, anoSeguinte: { type: Number, default: null } });
const emit = defineEmits(['mudou']);
const accao = useAccao();
const recusados = computed(() => props.pedidos.filter((p) => p.erros.length));
const aEspera = computed(() => props.pedidos.length - recusados.value.length);
const primeira = computed(() => !props.series.length && !props.pedidos.length);
/** O ano novo já tem as séries, ou ainda faltam? */
const anoNovo = computed(() => {
  if (!props.anoSeguinte) return '';
  if (props.pedidos.some((p) => p.ano === props.anoSeguinte)) return `As séries de ${props.anoSeguinte} já foram pedidas à AGT e ainda faltam algumas. Sem elas não se pode emitir a partir de 1 de Janeiro.`;
  return props.series.some((s) => s.ano === props.anoSeguinte) ? `As séries de ${props.anoSeguinte} já cá estão.` : '';
});
const numero = (n) => new Intl.NumberFormat('pt-PT').format(n);

async function pedir() {
  const r = await accao.correr(() => recursoFacturacao.pedirSeries({}, undefined, { fila: false }));
  if (!r) return;
  accao.sucesso.value = r.pedidas ? 'As séries foram pedidas à AGT. Aparecem aqui assim que ela responder.' : 'Já estava tudo pedido. Vai tentar-se outra vez agora.';
  emit('mudou');
}
</script>

<template>
  <section class="card shadow-sm mb-3" aria-labelledby="t-series" data-series>
    <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
      <h2 id="t-series" class="h6 mb-0">Séries de facturação</h2>
      <button v-if="primeira || recusados.length" type="button" class="btn btn-sm" :class="primeira ? 'btn-primary' : 'btn-outline-primary'" :disabled="accao.ocupado.value"
              data-pedir-series @click="pedir">{{ primeira ? 'Pedir as séries à AGT' : 'Pedir outra vez' }}</button>
    </div>
    <div class="card-body small pb-0">
      <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
      <p v-if="primeira">Ainda não há nenhuma. É a AGT que as dá, e a partir daí cada pagamento passa a ter factura. As seguintes, e as de cada ano novo, pedem-se sozinhas.</p>
      <p v-if="anoNovo" data-ano-novo>{{ anoNovo }}</p>
      <p v-if="aEspera">{{ aEspera === 1 ? '1 pedido à espera' : `${aEspera} pedidos à espera` }} da resposta da AGT.</p>
      <div v-for="p in recusados" :key="p.id" class="alert alert-danger py-2" data-serie-recusada>
        <strong>{{ nomeSerie(p) }}, {{ p.ano }} ({{ p.estabelecimento }}):</strong> a AGT recusou o pedido. Confirme a adesão, a chave e o código do estabelecimento, e peça outra vez.
        <span v-for="(e, i) in p.erros" :key="i" class="d-block">{{ e.codigo }}: {{ e.descricao }}</span></div>
    </div>
    <div v-if="series.length" v-rotulos class="table-responsive tabela-cartoes">
      <table class="table table-sm mb-0 align-middle">
        <thead><tr><th>Série</th><th>Para quê</th><th>Ano</th><th>Onde</th><th class="text-end">Usados</th><th class="text-end">Faltam</th></tr></thead>
        <tbody>
          <tr v-for="s in series" :key="s.id">
            <td>{{ s.codigo }}</td><td class="small">{{ nomeSerie(s) }}</td><td>{{ s.ano }}</td><td>{{ s.estabelecimento }}</td>
            <td class="text-end">{{ numero(s.usados) }}</td><td class="text-end">{{ numero(s.faltam) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
