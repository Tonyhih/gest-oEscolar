<script setup>
import { computed, ref, watch } from 'vue';
import { OPCOES_FIM, regrasDasTurmas, resumoDasRegras } from '@/dominio/horario/regras.js';

// O que cada disciplina pede ao último tempo do dia (RF131). Vem preenchido com as regras de origem.
const props = defineProps({
  turmas: { type: Array, required: true },       // de GET /horario
  ocupado: { type: Boolean, default: false },
});
const emit = defineEmits(['gravar']);            // só o que muda: [{ id, fimDoDia }]

const regras = computed(() => regrasDasTurmas(props.turmas));
const escolhas = ref({});                        // { chave: fimDoDia }
// Se os dados mudarem por outro motivo (a sala de uma turma), o que ainda não foi gravado não se perde
watch(regras, (lista, antes = []) => {
  const era = new Map(antes.map((r) => [r.chave, r.fimDoDia]));
  const porGravar = (c) => era.has(c) && escolhas.value[c] !== era.get(c);
  escolhas.value = Object.fromEntries(lista.map((r) => [r.chave, porGravar(r.chave) ? escolhas.value[r.chave] : r.fimDoDia]));
}, { immediate: true });

const mudadas = computed(() => regras.value.filter((r) => escolhas.value[r.chave] !== r.fimDoDia));
const diferentes = computed(() => regras.value.some((r) => escolhas.value[r.chave] !== r.fimDeOrigem));
const resumo = computed(() => resumoDasRegras(regras.value));
function repor() { escolhas.value = Object.fromEntries(regras.value.map((r) => [r.chave, r.fimDeOrigem])); }
const gravar = () => emit('gravar', mudadas.value.flatMap((r) => r.ids.map((id) => ({ id, fimDoDia: escolhas.value[r.chave] }))));
</script>

<template>
  <details v-if="regras.length" class="card mb-3" data-regras>
    <summary class="card-body py-2 small"><strong>Regras das disciplinas.</strong> {{ resumo }}</summary>
    <form class="card-body pt-0" @submit.prevent="gravar">
      <p class="small text-body-secondary">Escolha que disciplinas podem ficar no último tempo do dia. Quanto mais disciplinas nunca puderem, mais tempos podem ficar sozinhos.</p>
      <div class="row g-2">
        <div v-for="(r, i) in regras" :key="r.chave" class="col-md-6 col-xl-4 d-flex align-items-center gap-2">
          <label class="small flex-grow-1" :for="`regra-${i}`">{{ r.nome }}</label>
          <select :id="`regra-${i}`" v-model="escolhas[r.chave]" class="form-select form-select-sm escolha" :class="{ 'border-primary': escolhas[r.chave] !== r.fimDoDia }" :disabled="ocupado">
            <option v-for="o in OPCOES_FIM" :key="o.valor" :value="o.valor">{{ o.nome }}</option>
          </select>
        </div>
      </div>
      <div class="d-flex flex-wrap gap-2 mt-3">
        <button type="submit" class="btn btn-sm btn-primary" :disabled="ocupado || !mudadas.length" data-gravar-regras>Gravar regras</button>
        <button v-if="diferentes" type="button" class="btn btn-sm btn-outline-secondary" :disabled="ocupado" data-repor-regras @click="repor">Repor as de origem</button>
      </div>
    </form>
  </details>
</template>

<style scoped>
summary { cursor: pointer; }
.escolha { width: 9.5rem; flex-shrink: 0; }
</style>
