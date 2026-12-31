<script setup>
import { computed, ref } from 'vue';
import { DIAS, NOMES_TURNOS, TURNOS } from '@/dominio/horario/problema.js';
import { substituicoes } from '@/dominio/horario/substituicoes.js';

// Quando um professor falta (RF123): as aulas dele nesse dia e quem está livre em cada uma. Só mostra; não grava nada.
const props = defineProps({
  problema: { type: Object, required: true },
  grelha: { type: Array, required: true },
  horas: { type: Array, required: true }, // por turno, as horas dos seis tempos
  porGravar: { type: Boolean, default: false }, // só servem com o horário gravado
});

const hoje = new Date().getDay() - 1; // -1 ao domingo
const dia = ref(Math.max(hoje, 0));
const ausentes = ref([]);             // ids: a lista de professores pode mudar de ordem
const indice = (id) => props.problema.professores.findIndex((p) => p.id === id);
const nome = (p) => props.problema.professores[p].nome;
const porEscolher = computed(() => {
  const comAulas = new Set(props.problema.turmas.flatMap((t) => t.disciplinas.map((d) => d.professor)));
  return props.problema.professores.filter((p, i) => comAulas.has(i) && !ausentes.value.includes(p.id));
});
const faltam = computed(() => ausentes.value.filter((id) => indice(id) >= 0));
const aulas = computed(() => substituicoes(props.problema, props.grelha, { dia: dia.value, ausentes: faltam.value.map(indice) }));
const razoes = (l) => [l.naEscola ? 'já está na escola' : 'teria de vir à escola', l.mesmaDisciplina && 'dá a mesma disciplina', l.daTurma && 'é professor da turma'].filter(Boolean).join(', ');
const daSugestao = (a) => a.livres.find((l) => l.professor === a.sugestao);
const outros = (a) => a.livres.filter((l) => l.professor !== a.sugestao);

function juntar(e) {
  if (e.target.value) ausentes.value = [...ausentes.value, e.target.value];
  e.target.value = '';
}
</script>

<template>
  <details class="card mb-3" data-substituicoes>
    <summary class="card-body py-2 small"><strong>Substituições.</strong> Um professor faltou? Veja quem está livre.</summary>
    <div v-if="porGravar" class="card-body pt-0 small" data-grave-primeiro>Grave o horário para ver quem pode substituir.</div>
    <div v-else class="card-body pt-0">
      <div class="row g-2 mb-2">
        <div class="col-md-4">
          <label class="form-label small mb-0" for="sub-dia">Dia</label>
          <select id="sub-dia" v-model.number="dia" class="form-select form-select-sm">
            <option v-for="(d, i) in DIAS" :key="d" :value="i">{{ d }}{{ i === hoje ? ' (hoje)' : '' }}</option>
          </select>
        </div>
        <div class="col-md-8">
          <label class="form-label small mb-0" for="sub-quem">{{ faltam.length ? 'Falta mais alguém?' : 'Quem falta' }}</label>
          <select id="sub-quem" class="form-select form-select-sm" @change="juntar">
            <option value="">Escolher professor</option>
            <option v-for="p in porEscolher" :key="p.id" :value="p.id">{{ p.nome }}</option>
          </select>
        </div>
      </div>
      <div v-if="faltam.length" class="d-flex flex-wrap gap-2 mb-2">
        <button v-for="id in faltam" :key="id" type="button" class="btn btn-sm btn-outline-secondary" :aria-label="`Tirar ${nome(indice(id))} da lista de quem falta`"
                data-ausente @click="ausentes = ausentes.filter((x) => x !== id)">{{ nome(indice(id)) }} <span aria-hidden="true">×</span></button>
      </div>
      <p v-if="faltam.length && !aulas.length" class="small mb-0">Sem aulas para substituir neste dia.</p>
      <ul v-if="aulas.length" class="list-group" aria-live="polite">
        <li v-for="a in aulas" :key="a.chave" class="list-group-item small" data-aula>
          <strong>{{ a.tempo }}.º tempo</strong> ({{ NOMES_TURNOS[TURNOS[a.turno]].toLowerCase() }}, {{ horas[a.turno][a.tempo - 1] }}) · {{ a.turma }} · {{ a.disciplina }}<template v-if="faltam.length > 1"> · falta {{ nome(a.ausente) }}</template>
          <div v-if="a.sugestao >= 0">Sugestão: <strong data-sugestao>{{ nome(a.sugestao) }}</strong> ({{ razoes(daSugestao(a)) }})</div>
          <div v-else class="text-danger">Não há ninguém livre neste tempo.</div>
          <details v-if="outros(a).length"><summary>{{ outros(a).length === 1 ? 'Mais 1 livre' : `Mais ${outros(a).length} livres` }}</summary>
            <ul class="mb-0"><li v-for="l in outros(a)" :key="l.professor">{{ nome(l.professor) }} ({{ razoes(l) }})</li></ul></details>
        </li>
      </ul>
    </div>
  </details>
</template>

<style scoped>
summary { cursor: pointer; }
</style>
