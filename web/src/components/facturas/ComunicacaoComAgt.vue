<script setup>
import { computed } from 'vue';
import { facturacao as recursoFacturacao } from '@/api/recursos/facturacao.js';
import { useAccao } from '@/composables/usePedido.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { IMPEDIMENTOS } from '@/util/facturacao.js';
import { data as fData, dataHora, kz } from '@/util/formatar.js';

// Quando a AGT não responde, ou quando se repôs uma cópia da base: se a escola pode emitir, o que já saiu em contingência, e o
// que o director tem de fazer.
const props = defineProps({
  comunicacao: { type: Object, default: null },
  contingencias: { type: Array, default: () => [] },
  reposicao: { type: Object, default: null },
});
const emit = defineEmits(['mudou']);
const accao = useAccao();
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
/** Da cópia reposta fala-se à parte, com o que falta fazer. */
const parada = computed(() => (props.comunicacao?.impedimento && props.comunicacao.impedimento !== 'reposicao' ? props.comunicacao.impedimento : null));

async function avisada(c) {
  if (await accao.correr(() => recursoFacturacao.marcarContingenciaAvisada(c.id, {}, undefined, { fila: false }), 'Ficou marcado que a AGT já foi informada.')) emit('mudou');
}
</script>

<template>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <section v-if="parada" class="alert alert-danger small" role="alert" data-impedimento>
    <h2 class="h6">Não se pode emitir facturas</h2>
    <p class="mb-0">{{ IMPEDIMENTOS[parada] }} Os pagamentos continuam a registar-se, sem factura.<template v-if="parada === 'sem_comunicacao'"> A emissão volta
      sozinha assim que a AGT responder.</template></p>
  </section>
  <section v-else-if="comunicacao?.nivel" class="alert small" :class="comunicacao.nivel === 'grave' ? 'alert-danger' : 'alert-warning'" role="alert" data-sem-comunicar>
    <h2 class="h6">Há {{ comunicacao.dias }} dias que a AGT não responde</h2>
    <p class="mb-0">Há facturas à espera dela. A lei só deixa emitir assim durante 60 dias: depois disso, a emissão pára. Avise a equipa do PJschool.</p>
  </section>

  <section v-for="c in contingencias" :key="c.id" class="alert alert-warning small" data-contingencia>
    <h2 class="h6">{{ c.fim ? `Emissão em contingência de ${dataHora(c.inicio)} a ${dataHora(c.fim)}` : `A AGT não recebe facturas, e emite-se em contingência desde ${dataHora(c.inicio)}` }}</h2>
    <p class="mb-2">{{ c.documentos ? `${plural(c.documentos, 'documento saiu', 'documentos saíram')} com essa indicação.` : 'Ainda não saiu nenhum documento assim.' }}
      {{ c.fim ? 'A AGT já voltou a receber.' : 'Seguem sozinhos quando ela voltar.' }}</p>
    <p v-if="c.avisadaEm" class="mb-0">A AGT foi informada em {{ dataHora(c.avisadaEm) }}.</p>
    <template v-else>
      <p class="mb-2"><strong>A lei manda a escola informar a AGT.</strong> O PJschool não o faz por si: informe-a e marque aqui.</p>
      <button type="button" class="btn btn-sm btn-primary" :disabled="accao.ocupado.value" @click="avisada(c)">Já informei a AGT</button>
    </template>
  </section>

  <section v-if="reposicao" class="alert small" :class="reposicao.terminadaEm ? 'alert-warning' : 'alert-danger'" data-reposicao>
    <h2 class="h6">{{ reposicao.causa === 'registada' ? `Foi reposta a cópia da base de dados de ${dataHora(reposicao.copiaDe)}` : 'A AGT tem facturas que esta base de dados não conhece' }}</h2>
    <p v-if="!reposicao.terminadaEm" class="mb-0">{{ IMPEDIMENTOS.reposicao }} Os pagamentos continuam a registar-se, sem factura. Não precisa de fazer nada: a emissão abre sozinha, com séries novas.</p>
    <p v-else class="mb-0">A emissão já voltou a abrir, com séries novas.</p>
    <template v-if="reposicao.porRecuperar.length">
      <p class="mt-2 mb-1"><strong>A AGT tem estas facturas e a cópia não as trouxe.</strong> Procure o duplicado de cada uma, registe outra vez o pagamento na ficha do
        aluno e diga que já tem a factura. Não sai outra.</p>
      <ul class="mb-0"><li v-for="f in reposicao.porRecuperar" :key="f.numero">{{ f.numero }} · {{ fData(f.data) }} · {{ kz(f.total) }}</li></ul>
    </template>
  </section>
</template>
