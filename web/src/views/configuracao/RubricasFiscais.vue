<script setup>
import { computed, reactive, watch } from 'vue';
import { facturacao as recursoFacturacao } from '@/api/recursos/facturacao.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { chaveFiscalidade, FISCALIDADES, textoImposto } from '@/util/facturacao.js';
import { kz } from '@/util/formatar.js';
import { vRotulos } from '@/directivas/rotulos.js';

// O que cada rubrica do preçário é para a AGT e que IVA leva. As propinas e os emolumentos vêm com uma sugestão, que só
// conta depois de o director a gravar. Tal como os dados fiscais, sem rede não fica na fila.
const props = defineProps({ regime: { type: String, default: null } });
const emit = defineEmits(['gravado']);
const { dados, carregando, erro, executar } = usePedido(() => recursoFacturacao.rubricas());
const accao = useAccao();
watch(() => props.regime, () => executar()); // o que vai na factura depende do regime

// Só o que o director mudou; o resto vem da API, por isso uma actualização da página não apaga escolhas por gravar
const escolhas = reactive({});
const escolha = (r) => escolhas[r.id] ?? chaveFiscalidade(r.fiscalidade ?? r.sugestao);
const porGravar = computed(() => (dados.value?.rubricas ?? []).filter((r) => escolha(r) && escolha(r) !== chaveFiscalidade(r.fiscalidade)));
const semEscolha = computed(() => (dados.value?.rubricas ?? []).filter((r) => !escolha(r)).length);

async function gravar() {
  const rubricas = porGravar.value.map((r) => {
    const { tipoOperacao, tratamentoIva } = FISCALIDADES.find((f) => chaveFiscalidade(f) === escolha(r));
    return { id: r.id, tipoOperacao, tratamentoIva };
  });
  const r = await accao.correr(() => recursoFacturacao.gravarRubricas({ rubricas }, undefined, { fila: false }), 'IVA das rubricas gravado.');
  if (!r) return;
  for (const { id } of rubricas) delete escolhas[id];
  dados.value = r;
  emit('gravado');
}
</script>

<template>
  <section class="card card-body shadow-sm mt-3" aria-labelledby="t-rubricas" data-rubricas>
    <h2 id="t-rubricas" class="h6">Rubricas e IVA</h2>
    <p class="small text-body-secondary">
      Diga o que é cada rubrica do preçário. Uma rubrica por confirmar não pode ir para uma factura.
      Confirme com o contabilista da escola, sobretudo o transporte e as refeições.</p>
    <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
    <EstadoPedido :carregando="carregando && !dados" :erro="erro" :vazio="!dados?.rubricas.length"
                  texto-vazio="Ainda não há rubricas em uso. Criam-se em Pagamentos › Preçário." @repetir="executar()">
      <form @submit.prevent="gravar">
        <div v-rotulos class="table-responsive tabela-cartoes">
          <table class="table table-sm align-middle">
            <thead><tr><th>Rubrica</th><th>O que é</th><th>Na factura</th></tr></thead>
            <tbody>
              <tr v-for="r in dados.rubricas" :key="r.id" :data-rubrica="r.nome">
                <td>{{ r.nome }}
                  <div class="small text-body-secondary">{{ [r.classe, r.anoLectivo, kz(r.valor)].filter(Boolean).join(' · ') }}</div></td>
                <td>
                  <select class="form-select form-select-sm" :value="escolha(r)" :aria-label="`O que é a rubrica ${r.nome}`"
                          @change="escolhas[r.id] = $event.target.value">
                    <option value="" disabled>Escolha…</option>
                    <option v-for="f in FISCALIDADES" :key="chaveFiscalidade(f)" :value="chaveFiscalidade(f)">{{ f.texto }}</option>
                  </select>
                </td>
                <td class="small">
                  <span v-if="!escolha(r)" class="badge text-bg-warning">Por escolher</span>
                  <span v-else-if="escolha(r) !== chaveFiscalidade(r.fiscalidade)" class="badge text-bg-warning">
                    {{ r.fiscalidade || escolhas[r.id] ? 'Por gravar' : 'Sugestão por confirmar' }}</span>
                  <template v-else-if="r.naFactura">{{ textoImposto(r.naFactura) }}</template>
                  <span v-else class="text-body-secondary">Depende do regime de IVA, por indicar em cima.</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="d-flex flex-wrap align-items-center gap-2">
          <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value || !porGravar.length">
            {{ porGravar.length ? `Confirmar e gravar (${porGravar.length})` : 'Gravar' }}</button>
          <span v-if="semEscolha" class="small text-body-secondary">{{ semEscolha === 1 ? '1 rubrica por escolher.' : `${semEscolha} rubricas por escolher.` }}</span>
        </div>
      </form>
    </EstadoPedido>
  </section>
</template>
