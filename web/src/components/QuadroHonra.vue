<script setup>
import { computed, ref, watch } from 'vue';
import { api } from '@/api/cliente.js';
import { usePedido } from '@/composables/usePedido.js';
import { nota1 } from '@/util/formatar.js';
import { iniciais } from '@/util/disciplinas.js';
import { PERIODOS_QUADRO, textoPeriodo, textoVazioQuadro } from '@/util/quadroHonra.js';
import EstadoPedido from '@/components/EstadoPedido.vue';

// Quadro de honra: os alunos com média de 15 valores ou mais (média das MT de todas as disciplinas),
// num trimestre ou no ano lectivo. Está nos inícios da escola, do professor e no portal (turma do aluno).
const props = defineProps({
  // /quadro-honra (escola e professor) ou /portal/alunos/:id/quadro-honra
  url: { type: String, required: true },
  // Aluno a destacar (o próprio aluno, ou o educando, no portal)
  destacar: { type: String, default: '' },
  // No portal só contam os trimestres publicados
  portal: { type: Boolean, default: false },
  // Etiqueta do aluno destacado: «Eu» para o aluno, «Educando» para o encarregado
  rotuloDestaque: { type: String, default: 'Educando' },
  limite: { type: Number, default: 8 },
  // Subtítulo quando se vêem todas as turmas: «Os melhores alunos da escola», «... das suas turmas»
  ambito: { type: String, default: '' },
  // Direcção e secretaria: ligação para o quadro de honra especial (publicado no portal, com fotografias)
  ligacaoEspecial: { type: Boolean, default: false },
  // Portal: mostra o lugar do próprio aluno na turma (só a posição dele, sem os colegas que não estão no quadro)
  posicao: { type: Boolean, default: false },
  rotuloPosicao: { type: String, default: 'Posição na turma' },
  titulo: { type: String, default: 'Quadro de honra' },
});

const escolha = ref(null);   // período escolhido; sem escolha, o que a API decidiu (o último trimestre com notas)
const turma = ref('');
const todos = ref(false);
const quadro = usePedido(() => api.get(props.url, {
  ...(escolha.value ? { periodo: escolha.value } : {}),
  ...(turma.value ? { turma: turma.value } : {}),
}));
const q = computed(() => quadro.dados.value);
watch([escolha, turma], () => { todos.value = false; quadro.executar(); });
watch(() => props.url, () => { escolha.value = null; quadro.executar(); });

const periodo = computed({
  get: () => escolha.value ?? (q.value?.periodo != null ? String(q.value.periodo) : null),
  set: (v) => { escolha.value = v; },
});
const alunos = computed(() => q.value?.alunos ?? []);
const lista = computed(() => (todos.value ? alunos.value : alunos.value.slice(0, props.limite)));
// Com mais de uma turma, mostra a turma de cada aluno e o filtro
const variasTurmas = computed(() => (q.value?.turmas?.length ?? 0) > 1);
const MEDALHAS = { 1: 'ouro', 2: 'prata', 3: 'bronze' };
const id = `qh-${Math.random().toString(36).slice(2, 8)}`;
</script>

<template>
  <section v-if="!q || q.disponivel !== false" class="card shadow-sm quadro-honra" :aria-labelledby="`${id}-titulo`" data-quadro-honra>
    <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
      <h2 :id="`${id}-titulo`" class="h6 mb-0 d-inline-flex align-items-center gap-2">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
             stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="9" r="6" /><path d="M8.5 13.9 7 22l5-3 5 3-1.5-8.1" /></svg>
        {{ titulo }}
        <span v-if="ambito && !turma" class="small fw-normal text-body-secondary">· {{ ambito }}</span>
      </h2>
      <div class="d-flex flex-wrap align-items-center gap-2">
        <select v-if="variasTurmas" v-model="turma" class="form-select form-select-sm w-auto" aria-label="Turma do quadro de honra">
          <option value="">Todas as turmas</option>
          <option v-for="t in q.turmas" :key="t.id" :value="t.id">{{ t.designacao }}</option>
        </select>
        <div class="btn-group btn-group-sm" role="group" aria-label="Período do quadro de honra">
          <template v-for="p in PERIODOS_QUADRO" :key="p.valor">
            <input :id="`${id}-${p.valor}`" v-model="periodo" class="btn-check" type="radio" :name="id" :value="p.valor" />
            <label class="btn btn-outline-primary" :for="`${id}-${p.valor}`">{{ p.texto }}</label>
          </template>
        </div>
      </div>
    </div>
    <div v-if="posicao && q && !quadro.carregando.value" class="posicao-propria" data-posicao-turma>
      <template v-if="q.proprio">
        <span class="lugar" aria-hidden="true">{{ q.proprio.posicao }}.º</span>
        <span class="flex-grow-1 min-w-0">
          <span class="d-block fw-semibold">{{ rotuloPosicao }}: {{ q.proprio.posicao }}.º de {{ q.proprio.total }}</span>
          <span class="small text-body-secondary">
            Média {{ nota1(q.proprio.media) }}<template v-if="q.proprio.mediaTurma !== null"> · média da turma {{ nota1(q.proprio.mediaTurma) }}</template>
            no {{ textoPeriodo(periodo) }}
          </span>
        </span>
      </template>
      <span v-else class="small text-body-secondary">A posição na turma aparece quando todas as notas do {{ textoPeriodo(periodo) }} estiverem publicadas.</span>
    </div>
    <EstadoPedido :carregando="quadro.carregando.value" :erro="quadro.erro.value" :vazio="!!q && alunos.length === 0"
                  :texto-vazio="textoVazioQuadro(periodo, { portal })" @repetir="quadro.executar()">
      <ol v-if="q" class="list-unstyled mb-0">
        <li v-for="x in lista" :key="`${x.turma.id}-${x.aluno.id}`" class="item" :class="[MEDALHAS[x.posicao], { meu: x.aluno.id === destacar }]">
          <span class="posicao" :aria-label="`${x.posicao}.º lugar`">{{ x.posicao }}.º</span>
          <span class="avatar-aluno" aria-hidden="true">{{ iniciais(x.aluno.nome) }}</span>
          <span class="flex-grow-1 min-w-0">
            <span class="d-block fw-semibold nome">
              {{ x.aluno.nome }}<span v-if="x.aluno.id === destacar" class="badge text-bg-primary ms-2 align-middle">{{ rotuloDestaque }}</span>
            </span>
            <span class="small text-body-secondary">
              <template v-if="variasTurmas || !portal">{{ x.turma.designacao }} · </template>{{ x.disciplinas }} {{ x.disciplinas === 1 ? 'disciplina' : 'disciplinas' }}
            </span>
          </span>
          <span class="media">{{ nota1(x.media) }}<span class="small text-body-secondary fw-normal">/{{ x.escalaMaxima }}</span></span>
        </li>
      </ol>
    </EstadoPedido>
    <div v-if="q" class="card-footer bg-transparent d-flex flex-wrap justify-content-between align-items-center gap-2">
      <span class="small text-body-secondary">
        Média de {{ q.limiar }} valores ou mais no {{ textoPeriodo(periodo) }}<template v-if="portal">, só com notas publicadas</template>
      </span>
      <RouterLink v-if="ligacaoEspecial" :to="{ name: 'quadro-honra-especial' }" class="small fw-semibold">
        Quadro especial para o portal, com fotografias
      </RouterLink>
      <button v-if="alunos.length > limite" type="button" class="btn btn-sm btn-outline-primary" @click="todos = !todos">
        {{ todos ? 'Mostrar menos' : `Mostrar todos (${alunos.length})` }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.min-w-0 { min-width: 0; }
.item { display: flex; align-items: center; gap: 0.85rem; padding: 0.75rem 1.25rem; border-top: 1px solid var(--ge-borda); }
.item:first-child { border-top: 0; }
.posicao { width: 2.2rem; flex: none; font-weight: 800; color: var(--bs-secondary-color); }
.avatar-aluno {
  display: inline-flex; align-items: center; justify-content: center; flex: none; width: 2.4rem; height: 2.4rem; border-radius: 50%;
  background: var(--bs-primary-bg-subtle); color: var(--bs-primary); font-weight: 700; font-size: 0.85rem;
}
.nome { line-height: 1.25; overflow-wrap: anywhere; }
.posicao-propria { display: flex; align-items: center; gap: 0.85rem; padding: 0.85rem 1.25rem; background: #eef5fd; border-bottom: 1px solid var(--ge-borda); }
.posicao-propria .lugar {
  display: inline-flex; align-items: center; justify-content: center; flex: none; min-width: 3rem; height: 3rem; padding: 0 0.4rem;
  border-radius: 0.8rem; background: var(--ge-azul); color: #fff; font-weight: 800; font-size: 1.2rem;
}
.media { font-weight: 800; font-size: 1.15rem; white-space: nowrap; }
.meu { box-shadow: inset 4px 0 0 var(--ge-azul-marca); }
/* Medalhas: ouro (laranja do logótipo), prata e bronze, como no ranking da turma */
.ouro { background: linear-gradient(90deg, rgba(239, 119, 22, 0.16), transparent 70%); }
.ouro .posicao { color: #8a3f06; }
.ouro .avatar-aluno { background: var(--ge-laranja); color: #0d2a52; box-shadow: 0 0 0 3px rgba(239, 119, 22, 0.3); }
.prata { background: linear-gradient(90deg, rgba(148, 163, 184, 0.16), transparent 70%); }
.prata .posicao { color: #64748b; }
.prata .avatar-aluno { background: #cbd5e1; color: #1e293b; }
.bronze .posicao { color: #9a5b2e; }
.bronze .avatar-aluno { background: #e8c3a3; color: #4a2a12; }
@media (max-width: 575.98px) {
  .item { gap: 0.6rem; padding: 0.7rem 1rem; }
  .posicao { width: 1.8rem; }
  .avatar-aluno { width: 2.1rem; height: 2.1rem; font-size: 0.78rem; }
}
</style>
