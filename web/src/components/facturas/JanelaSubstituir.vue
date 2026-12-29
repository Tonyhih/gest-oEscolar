<script setup>
import { computed, ref, watch } from 'vue';
import { facturacao as recursoFacturacao } from '@/api/recursos/facturacao.js';
import { useAccao } from '@/composables/usePedido.js';
import JanelaModal from '@/components/JanelaModal.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { MOTIVO_MAXIMO } from '@/util/facturacao.js';

// Outro documento no lugar de um que a AGT recusou (só o director). Numa factura pode corrigir-se o NIF; numa nota de crédito, o motivo.
const props = defineProps({ documento: { type: Object, default: null } });
const emit = defineEmits(['fechar', 'emitida']);
const accao = useAccao();
const escolha = ref('mesmo');
const nif = ref('');
const motivo = ref('');
const ehNota = computed(() => props.documento?.tipo === 'NC');
watch(() => props.documento, (d) => {
  // Se o erro era do NIF, o mesmo só servia para ser recusada outra vez
  escolha.value = d?.accao === 'nif' ? 'outro' : 'mesmo';
  nif.value = '';
  motivo.value = d?.motivo ?? '';
  accao.erro.value = null;
}, { immediate: true });
const pronta = computed(() => (ehNota.value ? motivo.value.trim().length >= 3 : escolha.value !== 'outro' || nif.value.trim().length > 0));

async function emitir() {
  const corpo = ehNota.value ? { motivo: motivo.value.trim() } : { outro: { nif: nif.value.trim() }, nenhum: { nif: null }, mesmo: {} }[escolha.value];
  const nova = await accao.correr(() => recursoFacturacao.substituir(props.documento.id, corpo, undefined, { fila: false }));
  if (nova) emit('emitida', nova);
}
</script>

<template>
  <JanelaModal :aberta="Boolean(documento)" :titulo="ehNota ? 'Emitir outra nota de crédito' : 'Emitir outra factura'" @fechar="emit('fechar')">
    <form v-if="documento" data-substituir @submit.prevent="emitir">
      <p class="small">No lugar da {{ documento.numero }}, que a AGT não aceitou. Leva um número novo e a família é avisada no portal.</p>
      <fieldset v-if="!ehNota">
        <legend class="form-label small mb-1">NIF de {{ documento.clienteNome }}</legend>
        <div class="form-check">
          <input id="sb-mesmo" v-model="escolha" class="form-check-input" type="radio" value="mesmo" />
          <label class="form-check-label" for="sb-mesmo">{{ documento.clienteNif ? `O mesmo: ${documento.clienteNif}` : 'Sem NIF, como estava' }}</label>
        </div>
        <div class="form-check">
          <input id="sb-outro" v-model="escolha" class="form-check-input" type="radio" value="outro" />
          <label class="form-check-label" for="sb-outro">{{ documento.clienteNif ? 'Outro NIF' : 'Com NIF' }}</label>
        </div>
        <input v-if="escolha === 'outro'" v-model="nif" class="form-control form-control-sm my-1" maxlength="30" autocomplete="off" required aria-label="NIF certo" data-foco />
        <div v-if="documento.clienteNif" class="form-check">
          <input id="sb-nenhum" v-model="escolha" class="form-check-input" type="radio" value="nenhum" />
          <label class="form-check-label" for="sb-nenhum">Sem NIF, como consumidor final</label>
        </div>
      </fieldset>
      <template v-else>
        <label class="form-label small mb-0" for="sb-motivo">Motivo</label>
        <input id="sb-motivo" v-model="motivo" class="form-control form-control-sm" required minlength="3" :maxlength="MOTIVO_MAXIMO" data-foco />
      </template>
      <MensagemAccao class="mt-2" :erro="accao.erro.value" />
      <button type="submit" class="btn btn-primary mt-3" :disabled="!pronta || accao.ocupado.value">{{ ehNota ? 'Emitir a nota de crédito' : 'Emitir a factura' }}</button>
    </form>
  </JanelaModal>
</template>
