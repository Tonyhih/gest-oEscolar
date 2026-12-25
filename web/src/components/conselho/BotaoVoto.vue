<script setup>
import { computed } from 'vue';
import { votoNecessario } from '@/util/conselho.js';

// A coluna «Voto»: o voto dado, ou o que falta para a nota mínima, num botão quando se pode votar.
const props = defineProps({
  linha: { type: Object, required: true }, minima: { type: Number, required: true }, podeVotar: { type: Boolean, default: false },
  sigla: { type: String, required: true },
});
defineEmits(['votar']);
const falta = computed(() => votoNecessario(props.linha.notaCalculada, props.minima));
</script>

<template>
  <button v-if="podeVotar && (linha.votos || falta)" type="button" class="btn btn-sm" :class="linha.votos ? 'btn-primary' : 'btn-outline-primary'"
          :aria-label="linha.votos ? `Voto de ${linha.votos} em ${sigla} de ${linha.aluno.nome}: ver ou retirar`
            : `Votar ${sigla} de ${linha.aluno.nome}: voto ${falta}`" @click="$emit('votar', linha)">
    {{ linha.votos ? `+${linha.votos}` : `Votar +${falta}` }}</button>
  <strong v-else-if="linha.votos" class="text-primary">+{{ linha.votos }}</strong>
  <span v-else class="vazio" aria-label="Sem voto">—</span>
</template>
