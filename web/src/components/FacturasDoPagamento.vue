<script setup>
import { computed } from 'vue';
import { useAccao } from '@/composables/usePedido.js';
import { ESTADOS_DOCUMENTO, ESTADOS_PAGAMENTO, TIPOS_DOCUMENTO, nomeFicheiro } from '@/util/facturacao.js';

// As facturas e notas de crédito que a PJ Facturação passou por um pagamento (RF122), com o PDF de cada uma.
// `pdf(id, nome)` descarrega: a secretaria e o portal têm caminhos diferentes.
const props = defineProps({ facturacao: { type: Object, required: true }, pdf: { type: Function, required: true } });
const accao = useAccao();
const estado = computed(() => ESTADOS_PAGAMENTO[props.facturacao.estado]);
// Um pagamento anulado antes de sair a factura não tem nada a mostrar
const vazio = computed(() => props.facturacao.estado === 'anulado' && !props.facturacao.documentos.length);
const descarregar = (d) => accao.correr(() => props.pdf(d.id, nomeFicheiro(d.numero)));
</script>

<template>
  <div v-if="!vazio" class="small mt-1" data-facturas>
    <span class="badge" :class="estado.classe">{{ estado.texto }}</span>
    <span v-if="facturacao.falha" class="d-block text-danger">{{ facturacao.falha }}</span>
    <span v-for="d in facturacao.documentos" :key="d.id" class="d-block">
      <button type="button" class="btn btn-link btn-sm p-0 align-baseline" :disabled="accao.ocupado.value"
              :aria-label="`${TIPOS_DOCUMENTO[d.tipo]} ${d.numero} em PDF`" @click="descarregar(d)">{{ d.numero }}</button>
      <span class="text-body-secondary"> · {{ TIPOS_DOCUMENTO[d.tipo] }}<template v-if="ESTADOS_DOCUMENTO[d.estado]"> · {{ ESTADOS_DOCUMENTO[d.estado] }}</template></span>
    </span>
    <span v-if="accao.erro.value" class="d-block text-danger" role="alert">{{ accao.erro.value.message }}</span>
  </div>
</template>
