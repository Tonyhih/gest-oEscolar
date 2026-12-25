<script setup>
import { computed, reactive } from 'vue';
import { professores as recursoProfessores } from '@/api/recursos/academico.js';
import { usePedido } from '@/composables/usePedido.js';
import { dataHora, nota1 } from '@/util/formatar.js';
import { ACCOES } from '@/util/auditoria.js';
import EstadoPedido from '@/components/EstadoPedido.vue';

// A auditoria do professor: o que mudou nas suas mini-pautas (por ele, pela direcção ou no conselho de notas), por
// quem, quando e porquê. A API só devolve as turmas e disciplinas que lhe estão atribuídas.
const filtro = reactive({ turma: '', disciplina: '', pagina: 1 });
const vazio = { dados: [], total: 0, limite: 20, pagina: 1 };
const lista = usePedido(() => recursoProfessores.auditoria({ turma: filtro.turma || undefined, disciplina: filtro.disciplina || undefined, pagina: filtro.pagina }),
  { inicial: vazio });
const r = computed(() => lista.dados.value ?? vazio);
const area = usePedido(() => recursoProfessores.eu());
const turmas = computed(() => (area.dados.value?.turmas ?? []).filter((t) => t.disciplinas?.length));
const disciplinas = computed(() => {
  const m = new Map();
  for (const t of turmas.value) if (!filtro.turma || t.id === filtro.turma) for (const d of t.disciplinas) m.set(d.id, d.nome ?? d.sigla);
  return [...m].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
});
function filtrar() {
  if (!disciplinas.value.some((d) => d.id === filtro.disciplina)) filtro.disciplina = '';
  filtro.pagina = 1;
  lista.executar();
}
function irPara(p) { filtro.pagina = p; lista.executar(); }
const paginas = computed(() => Math.max(1, Math.ceil(r.value.total / r.value.limite)));
const voto = (v) => (v ? `+${v}` : 'sem voto');
</script>

<template>
  <h1 class="h4 mb-1">Auditoria</h1>
  <p class="text-body-secondary">Todas as alterações nas suas mini-pautas.</p>
  <form class="row g-2 mb-3" @submit.prevent>
    <div class="col-6 col-md-4"><label class="form-label small" for="an-turma">Turma</label>
      <select id="an-turma" v-model="filtro.turma" class="form-select" @change="filtrar">
        <option value="">Todas</option><option v-for="t in turmas" :key="t.id" :value="t.id">{{ t.designacao }}</option>
      </select></div>
    <div class="col-6 col-md-4"><label class="form-label small" for="an-disciplina">Disciplina</label>
      <select id="an-disciplina" v-model="filtro.disciplina" class="form-select" @change="filtrar">
        <option value="">Todas</option><option v-for="d in disciplinas" :key="d.id" :value="d.id">{{ d.nome }}</option>
      </select></div>
  </form>
  <EstadoPedido :carregando="lista.carregando.value" :erro="lista.erro.value" :vazio="r.dados.length === 0"
                texto-vazio="Ainda não há alterações nas suas mini-pautas." @repetir="lista.executar()">
    <article v-for="x in r.dados" :key="x.id" class="card shadow-sm mb-2" :data-accao="x.accao">
      <div class="card-body py-2">
        <div class="d-flex flex-wrap justify-content-between gap-2">
          <h2 class="h6 mb-0">{{ x.disciplina.nome }} · {{ x.turma.designacao }}<template v-if="x.trimestre"> · {{ x.trimestre }}.º trimestre</template></h2>
          <time class="small text-body-secondary" :datetime="x.data">{{ dataHora(x.data) }}</time>
        </div>
        <p class="small mb-1"><span class="badge me-1" :class="x.proprio ? 'text-bg-secondary' : 'text-bg-warning'">{{ x.accao === 'votar' ? 'Voto do conselho' : ACCOES[x.accao] ?? x.accao }}</span>
          por <strong>{{ x.proprio ? 'si' : x.utilizador }}</strong></p>
        <p v-if="x.justificacao" class="small mb-1"><strong>Justificação:</strong> {{ x.justificacao }}</p>
        <ul v-if="x.alteracoes.length" class="list-unstyled mb-0 lista-alteracoes">
          <li v-for="(a, i) in x.alteracoes" :key="i">
            <span>{{ a.aluno }}</span>
            <span v-if="a.nota === 'Voto'"><strong>Voto {{ voto(a.para) }}</strong><template v-if="a.de"> (antes {{ voto(a.de) }})</template>
              <template v-if="a.para && a.notaCalculada !== null && a.notaCalculada !== undefined"> · média {{ a.notaCalculada }} → {{ a.notaCalculada + a.para }}</template>
              <template v-if="a.acrescimo"> · até +{{ nota1(a.acrescimo) }} em cada AV</template></span>
            <span v-else><strong>{{ a.nota }}</strong>: {{ nota1(a.de) }} → {{ nota1(a.para) }}</span>
          </li>
        </ul>
        <p v-else class="small text-body-secondary mb-0">{{ x.alunosGravados ? `${x.alunosGravados} alunos gravados (sem o pormenor das notas).` : 'Gravação sem mudanças nas notas.' }}</p>
      </div>
    </article>
    <nav v-if="paginas > 1" class="mt-2 d-flex align-items-center gap-2" aria-label="Páginas">
      <button type="button" class="btn btn-outline-secondary" :disabled="r.pagina <= 1" @click="irPara(r.pagina - 1)">Anterior</button>
      <span class="small">{{ r.pagina }} / {{ paginas }}</span>
      <button type="button" class="btn btn-outline-secondary" :disabled="r.pagina >= paginas" @click="irPara(r.pagina + 1)">Seguinte</button>
    </nav>
  </EstadoPedido>
</template>

<style scoped>
.lista-alteracoes li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.1rem 0.75rem; padding: 0.3rem 0; border-top: 1px solid var(--ge-borda); font-size: var(--ge-fs-14); }
</style>
