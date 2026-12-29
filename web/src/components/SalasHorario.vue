<script setup>
import { computed, reactive } from 'vue';
import { DIAS } from '@/dominio/horario/problema.js';
import { choquesDeSala, salasLivres, semSalaAoSabado } from '@/dominio/horario/salas.js';

// Avisa quando duas turmas ficam na mesma sala à mesma hora (RF122) e deixa mudar a sala ali mesmo.
const props = defineProps({
  problema: { type: Object, required: true },
  grelha: { type: Array, required: true },
  ocupado: { type: Boolean, default: false },
});
const emit = defineEmits(['mudar']); // { turma: id, sala }

const nova = reactive({}); // { idDaTurma: sala escrita }
const choques = computed(() => choquesDeSala(props.problema, props.grelha));
const semSala = computed(() => semSalaAoSabado(props.problema, props.grelha));
/** Uma linha por turma a mudar, com as salas livres para ela. */
const linha = (i) => {
  const t = props.problema.turmas[i];
  const livres = salasLivres(props.problema, props.grelha, i);
  return { i, id: t.id, nome: t.designacao, livres };
};
const aMudar = computed(() => [...new Set(choques.value.map((c) => c.turmas[1]))].map(linha)
  .map((l) => ({ ...l, choques: choques.value.filter((c) => c.turmas[1] === l.i) })));
const porIndicar = computed(() => semSala.value.map(linha));
const valor = (l) => nova[l.id] ?? l.livres[0] ?? '';
const nomes = (dias) => dias.map((d) => DIAS[d].toLowerCase()).join(', ');
function mudar(l) {
  const sala = valor(l).trim();
  if (!sala) return;
  delete nova[l.id];
  emit('mudar', { turma: l.id, sala });
}
</script>

<template>
  <div v-if="aMudar.length" class="alert alert-warning py-2" role="alert" data-choques-sala>
    <strong>Há turmas na mesma sala à mesma hora.</strong>
    <form v-for="l in aMudar" :key="l.id" class="mt-2" @submit.prevent="mudar(l)">
      <p v-for="c in l.choques" :key="c.turmas[0]" class="small mb-1">Sala {{ c.sala }} ({{ nomes(c.dias) }}): {{ problema.turmas[c.turmas[0]].designacao }} e {{ l.nome }}.</p>
      <div class="d-flex flex-wrap gap-2 align-items-center">
        <label class="small" :for="`sala-${l.id}`">Nova sala da {{ l.nome }}</label>
        <input :id="`sala-${l.id}`" :value="valor(l)" class="form-control form-control-sm sala" maxlength="30" required :list="`livres-${l.id}`" @input="nova[l.id] = $event.target.value" />
        <datalist :id="`livres-${l.id}`"><option v-for="s in l.livres" :key="s" :value="s" /></datalist>
        <button type="submit" class="btn btn-sm btn-primary" :disabled="ocupado">Mudar sala</button>
      </div>
      <p class="small mb-0">{{ l.livres.length ? `Livres neste horário: ${l.livres.join(', ')}.` : 'Nenhuma das salas usadas pelas outras turmas está livre a essas horas.' }} A sala muda em todos os dias da turma.</p>
    </form>
  </div>
  <details v-if="porIndicar.length" class="small mb-3" data-sem-sala>
    <summary>{{ porIndicar.length }} {{ porIndicar.length === 1 ? 'turma com aulas ao sábado não tem' : 'turmas com aulas ao sábado não têm' }} sala indicada, e por isso não se sabe se chocam com outra</summary>
    <form v-for="l in porIndicar" :key="l.id" class="d-flex flex-wrap gap-2 align-items-center mt-2" @submit.prevent="mudar(l)">
      <label :for="`sala-${l.id}`">Sala da {{ l.nome }}</label>
      <input :id="`sala-${l.id}`" :value="nova[l.id] ?? ''" class="form-control form-control-sm sala" maxlength="30" required :list="`livres-${l.id}`" @input="nova[l.id] = $event.target.value" />
      <datalist :id="`livres-${l.id}`"><option v-for="s in l.livres" :key="s" :value="s" /></datalist>
      <button type="submit" class="btn btn-sm btn-outline-primary" :disabled="ocupado">Indicar</button>
    </form>
  </details>
</template>

<style scoped>
.sala { width: 8rem; }
summary { cursor: pointer; }
</style>
