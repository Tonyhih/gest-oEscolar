<script setup>
import { computed, ref, watch } from 'vue';
import { disciplinasParaEspacos, paraEditar, paraGravar, resumoDosEspacos } from '@/dominio/horario/espacos.js';

// Os espaços da escola (RF132): o campo, os laboratórios, a sala de informática. Para cada um, quantas turmas lá cabem ao
// mesmo tempo e que disciplinas o usam. Sem nenhum, o horário não conta com eles.
const props = defineProps({
  turmas: { type: Array, required: true },       // de GET /horario
  espacos: { type: Array, required: true },      // de GET /horario
  ocupado: { type: Boolean, default: false },
});
const emit = defineEmits(['gravar']);            // o corpo de PUT /horario/espacos

const disciplinas = computed(() => disciplinasParaEspacos(props.turmas, props.espacos));
const porChave = computed(() => new Map(disciplinas.value.map((d) => [d.chave, d])));
const gravados = computed(() => JSON.stringify(paraEditar(props.espacos)));
const lista = ref([]);
// Só volta ao que está gravado quando isso muda: uma actualização da página não apaga o que se está a escrever
watch(gravados, (g) => { lista.value = JSON.parse(g); }, { immediate: true });

const mudou = computed(() => JSON.stringify(lista.value) !== gravados.value);
const resumo = computed(() => resumoDosEspacos(props.espacos));
/** As disciplinas que ainda não estão em nenhum espaço: cada uma usa só um. */
const livres = computed(() => {
  const usadas = new Set(lista.value.flatMap((e) => e.disciplinas.map((d) => d.chave)));
  return disciplinas.value.filter((d) => !usadas.has(d.chave));
});
function juntarEspaco() { lista.value.push({ nome: '', capacidade: 1, disciplinas: [] }); }
function juntarDisciplina(espaco, campo) {
  if (campo.value) espaco.disciplinas.push({ chave: campo.value, tempos: '' });
  campo.value = '';
}
/** Até à carga maior da disciplina; com todos os tempos no espaço, a escolha é «Todos». */
const opcoes = (d) => Array.from({ length: Math.max(0, porChave.value.get(d.chave).carga - 1, Number(d.tempos)) }, (_, i) => i + 1);
const gravar = () => emit('gravar', paraGravar(lista.value, disciplinas.value));
</script>

<template>
  <details class="card mb-3" data-espacos>
    <summary class="card-body py-2 small"><strong>Espaços da escola.</strong> {{ resumo }}</summary>
    <form class="card-body pt-0" @submit.prevent="gravar">
      <p class="small text-body-secondary">Registe o campo, os laboratórios ou a sala de informática. O horário nunca põe lá mais turmas do que as que cabem. Se tiver dois iguais, registe um só para 2 turmas. O espaço de cada aula aparece no PDF e, depois de publicar, nas contas dos professores, alunos e encarregados.</p>
      <fieldset v-for="(e, i) in lista" :key="i" class="border rounded p-3 mb-3" :disabled="ocupado" data-espaco>
        <legend class="visually-hidden">{{ e.nome || 'Espaço novo' }}</legend>
        <div class="d-flex flex-wrap gap-2 align-items-end">
          <div class="nome">
            <label class="form-label small mb-1" :for="`espaco-nome-${i}`">Espaço</label>
            <input :id="`espaco-nome-${i}`" v-model="e.nome" class="form-control form-control-sm" maxlength="60" required placeholder="Campo, laboratório…" />
          </div>
          <div>
            <label class="form-label small mb-1" :for="`espaco-turmas-${i}`">Turmas ao mesmo tempo</label>
            <input :id="`espaco-turmas-${i}`" v-model.number="e.capacidade" type="number" inputmode="numeric" min="1" max="20" step="1" class="form-control form-control-sm" required />
          </div>
          <button type="button" class="btn btn-sm btn-outline-danger ms-auto" :aria-label="`Tirar o espaço ${e.nome}`" data-tirar-espaco @click="lista.splice(i, 1)">Tirar</button>
        </div>
        <ul v-if="e.disciplinas.length" class="list-unstyled mt-3 mb-0">
          <li v-for="(d, j) in e.disciplinas" :key="d.chave" class="d-flex flex-wrap align-items-center gap-2 mb-2">
            <label class="small disciplina" :for="`espaco-${i}-${j}`">{{ porChave.get(d.chave).nome }}</label>
            <select :id="`espaco-${i}-${j}`" v-model="d.tempos" class="form-select form-select-sm tempos">
              <option value="">Todos os tempos</option>
              <option v-for="n in opcoes(d)" :key="n" :value="n">{{ n }} {{ n === 1 ? 'tempo' : 'tempos' }} por semana</option>
            </select>
            <button type="button" class="btn btn-sm btn-outline-secondary" :aria-label="`Tirar ${porChave.get(d.chave).nome}`" @click="e.disciplinas.splice(j, 1)">Tirar</button>
          </li>
        </ul>
        <div v-if="livres.length" class="mt-2">
          <label class="visually-hidden" :for="`espaco-juntar-${i}`">Juntar uma disciplina</label>
          <select :id="`espaco-juntar-${i}`" class="form-select form-select-sm w-auto mw-100" data-juntar-disciplina @change="juntarDisciplina(e, $event.target)">
            <option value="">+ Disciplina que usa este espaço</option>
            <option v-for="d in livres" :key="d.chave" :value="d.chave">{{ d.nome }}</option>
          </select>
        </div>
      </fieldset>
      <div class="d-flex flex-wrap gap-2">
        <button type="button" class="btn btn-sm btn-outline-primary" :disabled="ocupado || lista.length >= 30" data-juntar-espaco @click="juntarEspaco">+ Espaço</button>
        <button type="submit" class="btn btn-sm btn-primary" :disabled="ocupado || !mudou" data-gravar-espacos>Gravar espaços</button>
      </div>
    </form>
  </details>
</template>

<style scoped>
summary { cursor: pointer; }
.nome { flex: 1 1 12rem; max-width: 20rem; }
.disciplina { flex: 0 1 14rem; }
.tempos { width: 12rem; }
input[type='number'] { width: 6rem; }
@media (max-width: 575.98px) { .disciplina { flex-basis: 100%; } .tempos { flex: 1 1 0; } .nome { flex-basis: 100%; } }
</style>
