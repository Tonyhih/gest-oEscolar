<script setup>
import { ref } from 'vue';
import { mascaraDisponivel } from '@/util/mascara.js';

// Campo do PIN do aparelho. Tapa os algarismos, mas não é um campo do tipo «password»: o Safari ignora o
// autocomplete="off" e trata qualquer campo «password» como a palavra-passe do site. Com o PIN num campo desses
// logo a seguir à entrada, o iPhone propunha guardar o PIN por cima da palavra-passe da conta, e a entrada com o
// Face ID passava a falhar. Só nos browsers que não sabem tapar um campo de texto é que fica do tipo «password».
// Quem o usa dá a etiqueta, e esta não fala em palavra-passe (o Safari também decide pelas palavras da etiqueta).
const props = defineProps({
  modelValue: { type: String, required: true },
  tamanho: { type: Number, required: true },
});
const emit = defineEmits(['update:modelValue']);
const tipo = mascaraDisponivel() ? 'text' : 'password';
const campo = ref(null);

function escrever(evento) {
  const algarismos = evento.target.value.replace(/\D/g, '').slice(0, props.tamanho);
  if (evento.target.value !== algarismos) evento.target.value = algarismos;
  emit('update:modelValue', algarismos);
}
defineExpose({ focus: () => campo.value?.focus() });
</script>

<template>
  <input ref="campo" class="form-control pin-tapado" :type="tipo" :value="modelValue" inputmode="numeric" pattern="[0-9]*" :maxlength="tamanho"
         autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-1p-ignore data-bwignore data-lpignore="true"
         @input="escrever">
</template>

<style scoped>
.pin-tapado { -webkit-text-security: disc; }
</style>
