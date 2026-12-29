<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { facturacao as recursoFacturacao } from '@/api/recursos/facturacao.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import JanelaModal from '@/components/JanelaModal.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { MOTIVO_MAXIMO } from '@/util/facturacao.js';
import { lerPreco } from '@/util/cobranca.js';
import { kz } from '@/util/formatar.js';

// Devolver parte de uma factura (só o director): quanto, em cada linha, e porquê. Sem rede não fica na fila, porque o
// valor que ainda se pode devolver muda com cada nota.
const props = defineProps({ facturaId: { type: String, default: null } });
const emit = defineEmits(['fechar', 'passada']);
const factura = usePedido(() => recursoFacturacao.factura(props.facturaId), { imediato: false });
const accao = useAccao();
const motivo = ref('');
/** O que se escreveu em cada linha, pela ordem dela. */
const valores = reactive({});
watch(() => props.facturaId, (id) => {
  if (!id) return;
  motivo.value = '';
  accao.erro.value = null;
  factura.dados.value = null;
  for (const k of Object.keys(valores)) delete valores[k];
  factura.executar();
}, { immediate: true });

const linhas = computed(() => (factura.dados.value?.linhas ?? []).map((l) => {
  const valor = lerPreco(valores[l.ordem]) ?? 0;
  return { ...l, valor, erro: Number.isNaN(valor) ? 'Escreva um valor em kwanzas.' : valor > l.porDevolver ? `No máximo ${kz(l.porDevolver)}.` : '' };
}));
const total = computed(() => linhas.value.reduce((s, l) => s + (l.erro ? 0 : l.valor), 0));
const pronta = computed(() => total.value > 0 && !linhas.value.some((l) => l.erro) && motivo.value.trim().length >= 3);

async function passar() {
  const corpo = { motivo: motivo.value.trim(), linhas: linhas.value.filter((l) => l.valor > 0).map(({ ordem, valor }) => ({ ordem, valor })) };
  const nota = await accao.correr(() => recursoFacturacao.passarNotaDeCredito(props.facturaId, corpo, undefined, { fila: false }));
  if (nota) emit('passada', nota);
}
</script>

<template>
  <JanelaModal :aberta="Boolean(facturaId)" titulo="Devolver parte da factura" @fechar="emit('fechar')">
    <EstadoPedido :carregando="factura.carregando.value" :erro="factura.erro.value" @repetir="factura.executar()">
      <form v-if="factura.dados.value" data-nota-credito @submit.prevent="passar">
        <p class="small">Factura {{ factura.dados.value.numero }}, de {{ factura.dados.value.cliente.nome }}. Escreva quanto se devolve em cada linha, com o IVA incluído.
          Sai uma nota de crédito, e a factura continua a valer pelo resto.</p>
        <div v-for="l in linhas" :key="l.ordem" class="mb-2">
          <label class="form-label small mb-0" :for="`nc-${l.ordem}`">{{ l.descricao }}</label>
          <input :id="`nc-${l.ordem}`" v-model="valores[l.ordem]" class="form-control form-control-sm" :class="{ 'is-invalid': l.erro }" inputmode="decimal" autocomplete="off"
                 maxlength="16" placeholder="0,00" :disabled="!l.porDevolver" :aria-describedby="`nc-ajuda-${l.ordem}`" :data-foco="l.ordem === 1 ? '' : undefined" />
          <div :id="`nc-ajuda-${l.ordem}`" class="form-text" :class="{ 'text-danger': l.erro }">{{ l.erro || (l.porDevolver ? `De ${kz(l.total)}, ainda se pode devolver ${kz(l.porDevolver)}.` : 'Já foi toda devolvida.') }}</div>
        </div>
        <label class="form-label small mb-0" for="nc-motivo">Motivo</label>
        <input id="nc-motivo" v-model="motivo" class="form-control form-control-sm" required minlength="3" :maxlength="MOTIVO_MAXIMO" aria-describedby="nc-motivo-ajuda" />
        <div id="nc-motivo-ajuda" class="form-text">Vai na nota e para a AGT. Até {{ MOTIVO_MAXIMO }} caracteres.</div>
        <MensagemAccao class="mt-2" :erro="accao.erro.value" />
        <button type="submit" class="btn btn-primary mt-3" :disabled="!pronta || accao.ocupado.value">Passar nota de crédito<template v-if="total"> de {{ kz(total) }}</template></button>
      </form>
    </EstadoPedido>
  </JanelaModal>
</template>
