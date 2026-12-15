<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/api/cliente.js';
import { usePedido } from '@/composables/usePedido.js';
import { nota1 } from '@/util/formatar.js';
import { corDisciplina } from '@/util/disciplinas.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import IconeMenu from '@/components/IconeMenu.vue';

// Mapa geral: numa turma, as notas de todas as disciplinas do professor num trimestre, lado a lado.
const route = useRoute();
const router = useRouter();
const COLUNAS = [
  { chave: 'mac', nome: 'MAC', titulo: 'Média das avaliações contínuas' },
  { chave: 'npp', nome: 'NPP', titulo: 'Nota da prova do professor' },
  { chave: 'npt', nome: 'NPT', titulo: 'Nota da prova trimestral' },
  { chave: 'mt', nome: 'MT', titulo: 'Média do trimestre' },
];

const area = usePedido(() => api.get('/professores/eu'));
/** Só as turmas com grelha de notas onde o professor lecciona. */
const turmas = computed(() => (area.dados.value?.turmas ?? []).filter((t) => t.avaliacao === 'numerica' && t.disciplinas.length));
const turmaId = ref(route.query.turma ?? '');
const trimestre = ref(Number(route.query.trimestre) || 1);
const turma = computed(() => turmas.value.find((t) => t.id === turmaId.value));


const mapa = usePedido(async () => {
  const t = turma.value;
  if (!t) return null;
  const grelhas = await Promise.all(t.disciplinas.map((d) =>
    api.get(`/turmas/${t.id}/disciplinas/${d.id}/notas`, { trimestre: trimestre.value })));
  // Uma linha por aluno, com as notas de cada disciplina
  const alunos = new Map();
  grelhas.forEach((linhas, i) => {
    for (const l of linhas) {
      if (!alunos.has(l.matricula)) alunos.set(l.matricula, { matricula: l.matricula, nome: l.aluno.nome, notas: {} });
      alunos.get(l.matricula).notas[t.disciplinas[i].id] = l;
    }
  });
  return {
    disciplinas: t.disciplinas,
    minima: t.minimaAprovacao ?? 10,
    alunos: [...alunos.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt')),
  };
}, { imediato: false });

watch(turmas, (lista) => {
  // A turma do endereço (se for válida) ou a primeira; mudar a turma volta a carregar o mapa
  if (lista.some((t) => t.id === turmaId.value)) mapa.executar();
  else turmaId.value = lista[0]?.id ?? '';
});
watch([turmaId, trimestre], ([id, n]) => {
  router.replace({ query: { ...(id ? { turma: id } : {}), trimestre: n } });
  mapa.executar();
});

const m = computed(() => mapa.dados.value);
const valor = (a, d, c) => a.notas[d.id]?.[c] ?? null;
const negativa = (v) => v !== null && m.value && v < m.value.minima;
const negativas = (a) => m.value.disciplinas.filter((d) => negativa(valor(a, d, 'mt'))).length;
/** Média da turma numa coluna, só com as notas lançadas. */
function media(d, c) {
  const vs = m.value.alunos.map((a) => valor(a, d, c)).filter((v) => v !== null);
  return vs.length ? vs.reduce((s, v) => s + v, 0) / vs.length : null;
}
const imprimir = () => window.print();
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-end gap-3 mb-3">
    <div>
      <h1 class="h4 mb-1">Mapa geral</h1>
      <p class="text-body-secondary mb-0">As notas de todas as suas disciplinas numa turma, por trimestre.</p>
    </div>
    <button type="button" class="btn btn-outline-primary d-inline-flex align-items-center gap-2 nao-imprimir" :disabled="!m" @click="imprimir">
      <IconeMenu nome="imprimir" :tamanho="16" />Imprimir
    </button>
  </div>

  <EstadoPedido :carregando="area.carregando.value" :erro="area.erro.value" :vazio="turmas.length === 0"
                texto-vazio="Não tem turmas com notas no ano lectivo activo." @repetir="area.executar()">
    <div class="card shadow-sm mb-3 nao-imprimir">
      <div class="card-body d-flex flex-wrap align-items-end gap-3">
        <div>
          <label class="form-label small fw-medium" for="mapa-turma">Turma</label>
          <select id="mapa-turma" v-model="turmaId" class="form-select">
            <option v-for="t in turmas" :key="t.id" :value="t.id">{{ t.designacao }}</option>
          </select>
        </div>
        <div>
          <span id="mapa-trimestre" class="form-label small fw-medium d-block">Trimestre</span>
          <div class="btn-group" role="group" aria-labelledby="mapa-trimestre">
            <template v-for="n in 3" :key="n">
              <input :id="`tri-${n}`" v-model="trimestre" class="btn-check" type="radio" name="trimestre" :value="n" />
              <label class="btn btn-outline-primary" :for="`tri-${n}`">{{ n }}.º</label>
            </template>
          </div>
        </div>
        <div v-if="turma" class="d-flex flex-wrap gap-1 ms-auto">
          <span v-for="d in turma.disciplinas" :key="d.id" class="pastilha" :class="corDisciplina(d.sigla)">{{ d.sigla }} · {{ d.nome }}</span>
        </div>
      </div>
    </div>

    <p class="so-imprimir fw-semibold">{{ turma?.designacao }} · {{ trimestre }}.º trimestre</p>

    <EstadoPedido :carregando="mapa.carregando.value" :erro="mapa.erro.value" :vazio="!!m && m.alunos.length === 0"
                  texto-vazio="Não há alunos matriculados nesta turma." @repetir="mapa.executar()">
      <div v-if="m" class="card shadow-sm">
        <div class="table-responsive">
          <table id="mapa-geral" class="table table-sm table-bordered align-middle mb-0 mapa">
            <thead>
              <tr>
                <th rowspan="2" class="nome">Aluno</th>
                <th v-for="d in m.disciplinas" :key="d.id" colspan="4" class="text-center disciplina" :class="corDisciplina(d.sigla)"
                    :title="d.nome">{{ d.sigla }}</th>
                <th rowspan="2" class="text-center" title="Disciplinas com média do trimestre negativa">Neg.</th>
              </tr>
              <tr>
                <template v-for="d in m.disciplinas" :key="d.id">
                  <th v-for="c in COLUNAS" :key="c.chave" class="text-center" :class="{ mt: c.chave === 'mt' }" :title="c.titulo">{{ c.nome }}</th>
                </template>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(a, i) in m.alunos" :key="a.matricula">
                <td class="nome"><span class="text-body-secondary me-1">{{ i + 1 }}.</span>{{ a.nome }}</td>
                <template v-for="d in m.disciplinas" :key="d.id">
                  <td v-for="c in COLUNAS" :key="c.chave" class="text-center"
                      :class="{ mt: c.chave === 'mt', 'text-danger fw-semibold': negativa(valor(a, d, c.chave)) }">{{ nota1(valor(a, d, c.chave)) }}</td>
                </template>
                <td class="text-center" :class="{ 'text-danger fw-semibold': negativas(a) }">{{ negativas(a) }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <th class="nome">Média da turma</th>
                <template v-for="d in m.disciplinas" :key="d.id">
                  <td v-for="c in COLUNAS" :key="c.chave" class="text-center fw-semibold" :class="{ mt: c.chave === 'mt' }">{{ nota1(media(d, c.chave)) }}</td>
                </template>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <p class="small text-body-secondary mt-2 mb-0">
        MAC: média das avaliações contínuas · NPP: prova do professor · NPT: prova trimestral · MT: média do trimestre.
        A vermelho, as notas abaixo de {{ m?.minima }} valores.
      </p>
    </EstadoPedido>
  </EstadoPedido>
</template>

<style scoped>
.pastilha {
  display: inline-block; padding: 0.15rem 0.6rem; border-radius: 999px; font-size: 0.75rem; font-weight: 600;
  background: var(--disc-fundo); color: var(--disc-texto);
}
.mapa { font-size: 0.875rem; }
.mapa th, .mapa td { white-space: nowrap; }
.mapa .nome { position: sticky; left: 0; z-index: 1; background: var(--bs-body-bg); min-width: 12rem; }
.mapa thead .disciplina { background: var(--disc-fundo); color: var(--disc-texto); font-weight: 800; }
.mapa .mt { background: var(--bs-primary-bg-subtle); }
.mapa tfoot th, .mapa tfoot td { background: var(--ge-cabecalho-tabela); }
.so-imprimir { display: none; }
@media print {
  .so-imprimir { display: block; }
  .mapa .nome { position: static; }
}
</style>
