<script setup>
import { computed, ref, watch } from 'vue';
import { PONTO, pinEscrito } from '@/util/campoPin.js';

// Campo do PIN do aparelho. O Safari do iPhone trata como palavra-passe do site qualquer campo do tipo «password»
// (ignora o autocomplete="off") e também um campo de texto tapado pelo CSS (-webkit-text-security). Com o PIN num
// campo desses, logo a seguir à entrada, o iPhone guardava o PIN por cima da palavra-passe da conta, e a entrada
// com o Face ID passava a falhar.
// Por isso o campo é de texto simples e nunca tem os algarismos: mostra um «•» por algarismo, e o PIN fica só no
// v-model. Não há nada no ecrã que o Safari possa tomar por uma palavra-passe.
// Quem o usa dá a etiqueta, e esta não fala em palavra-passe (o Safari também decide pelas palavras da etiqueta).
const props = defineProps({
  modelValue: { type: String, required: true },
  tamanho: { type: Number, required: true },
});
const emit = defineEmits(['update:modelValue']);
const campo = ref(null);
const pontos = computed(() => PONTO.repeat(props.modelValue.length));
// O PIN escrito até agora: não espera pela volta do v-model entre duas teclas seguidas
let actual = props.modelValue;
watch(() => props.modelValue, (v) => { actual = v; });

function escrever(evento) {
  const pin = pinEscrito(actual, evento.target.value, props.tamanho);
  actual = pin;
  evento.target.value = PONTO.repeat(pin.length);
  emit('update:modelValue', pin);
}
defineExpose({ focus: () => campo.value?.focus() });
</script>

<template>
  <input ref="campo" class="form-control" type="text" :value="pontos" inputmode="numeric" :maxlength="tamanho"
         autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-1p-ignore data-bwignore data-lpignore="true"
         data-campo-pin @input="escrever">
</template>
