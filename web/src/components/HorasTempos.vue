<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { NOMES_TURNOS, TEMPOS, TURNOS } from '@/dominio/horario/problema.js';
import { horasDoDia, horasDoTurno } from '@/dominio/horario/horas.js';

// As horas dos tempos de cada turno (RF121): cinco números por turno e o resultado à vista. Vêm preenchidas.
const props = defineProps({
  horas: { type: Object, required: true },       // { manha: { inicio, duracao, pausa, intervalo, intervaloDepois }, … }
  sugeridas: { type: Boolean, default: false },  // a escola ainda não confirmou as horas
  ocupado: { type: Boolean, default: false },
});
const emit = defineEmits(['gravar']);

const copia = (h) => JSON.parse(JSON.stringify(h));
const form = reactive(copia(props.horas));
const aberto = ref(false);
watch(() => props.horas, (h) => Object.assign(form, copia(h)));

const NUMEROS = [
  ['duracao', 'Duração de cada tempo (min)', 20, 90],
  ['pausa', 'Pausa entre tempos (min)', 0, 30],
  ['intervalo', 'Intervalo grande (min)', 0, 60],
];
const mudou = computed(() => JSON.stringify(form) !== JSON.stringify(props.horas));
const resumo = computed(() => TURNOS.map((t) => `${NOMES_TURNOS[t]} ${horasDoDia(props.horas[t])}`).join(' · '));
</script>

<template>
  <details class="card mb-3" data-horas :open="aberto" @toggle="aberto = $event.target.open">
    <summary class="card-body py-2 small"><strong>Horas dos tempos.</strong> {{ resumo }}
      <span v-if="sugeridas" class="badge text-bg-warning">sugeridas</span></summary>
    <form class="card-body pt-0" @submit.prevent="emit('gravar', copia(form))">
      <p class="small text-body-secondary">
        <template v-if="sugeridas">Estas horas são uma sugestão: confirme-as ou mude-as. </template>
        As horas gravadas aparecem logo a quem já vê o horário. Ao sábado, todas as turmas usam as horas da manhã.</p>
      <div class="row g-3">
        <fieldset v-for="t in TURNOS" :key="t" class="col-md-4">
          <legend class="h6">{{ NOMES_TURNOS[t] }}</legend>
          <label class="form-label small mb-0" :for="`ht-${t}-inicio`">Começa às</label>
          <input :id="`ht-${t}-inicio`" v-model="form[t].inicio" type="time" class="form-control form-control-sm mb-2" required />
          <template v-for="[campo, rotulo, min, max] in NUMEROS" :key="campo">
            <label class="form-label small mb-0" :for="`ht-${t}-${campo}`">{{ rotulo }}</label>
            <input :id="`ht-${t}-${campo}`" v-model.number="form[t][campo]" type="number" :min="min" :max="max" class="form-control form-control-sm mb-2" required />
          </template>
          <label class="form-label small mb-0" :for="`ht-${t}-depois`">O intervalo grande é depois do</label>
          <select :id="`ht-${t}-depois`" v-model.number="form[t].intervaloDepois" class="form-select form-select-sm mb-2">
            <option v-for="n in TEMPOS - 1" :key="n" :value="n">{{ n }}.º tempo</option>
          </select>
          <ol class="small mb-0 ps-3" :data-resultado="t"><li v-for="h in horasDoTurno(form[t])" :key="h">{{ h }}</li></ol>
        </fieldset>
      </div>
      <button type="submit" class="btn btn-sm btn-primary mt-3" :disabled="ocupado || (!mudou && !sugeridas)">{{ sugeridas && !mudou ? 'Confirmar estas horas' : 'Gravar horas' }}</button>
    </form>
  </details>
</template>

<style scoped>
summary { cursor: pointer; }
</style>
