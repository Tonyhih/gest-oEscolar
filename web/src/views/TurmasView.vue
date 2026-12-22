<script setup>
import { classeComCurso } from '@/util/cursos.js';
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { anosLectivos, classes as recursoClasses, cursos as recursoCursos } from '@/api/recursos/estrutura.js';
import { professores as recursoProfessores } from '@/api/recursos/academico.js';
import { escola as recursoEscola } from '@/api/recursos/escola.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';

// Dentro da Configuração (director), como separador: o título passa a h2 e o «Configuração da escola» é o h1
defineProps({ separador: { type: Boolean, default: false } });
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import BotaoApagar from '@/components/BotaoApagar.vue';
import { FILTROS_TURMAS, filtrarTurmas } from '@/util/filtroTurmas.js';

const auth = useAutenticacao();
const gere = computed(() => auth.temPerfil('director', 'subdirector_pedagogico', 'subdirector_administrativo', 'secretaria'));

const anos = usePedido(() => anosLectivos.listar(), { inicial: [] });
const anoId = ref('');
watch(() => anos.dados.value, (lista) => { if (!anoId.value) anoId.value = lista.find((a) => a.activo)?.id ?? lista[0]?.id ?? ''; });
const turmas = usePedido(() => (anoId.value ? recursoTurmas.listar({ anoLectivo: anoId.value }) : Promise.resolve([])), { inicial: [], imediato: false });
watch(anoId, () => turmas.executar());

// Os subdirectores criam turmas só se o director os autorizar (ligado por omissão); o director muda em Configuração > Permissões
const escola = usePedido(() => (gere.value ? recursoEscola.obter() : Promise.resolve(null)), { inicial: null });
const COLUNA_AUTORIZACAO = { subdirector_pedagogico: 'subpedagogicoCriaTurmas', subdirector_administrativo: 'subadministrativoCriaTurmas' };
const podeCriar = computed(() => gere.value && (!COLUNA_AUTORIZACAO[auth.perfil] || escola.dados.value?.[COLUNA_AUTORIZACAO[auth.perfil]] !== false));
const semAutorizacao = computed(() => gere.value && !podeCriar.value);

// Criação de turmas (direcção e secretaria)
const classes = usePedido(() => (gere.value ? recursoClasses.listar() : Promise.resolve([])), { inicial: [] });
const cursos = usePedido(() => (gere.value ? recursoCursos.listar() : Promise.resolve([])), { inicial: [] });
const professores = usePedido(() => (gere.value ? recursoProfessores.listar() : Promise.resolve([])), { inicial: [] });
const mostrarForm = ref(false);
const nova = reactive({ classe: '', curso: '', nome: 'A', turno: 'manha', sala: '', capacidade: 40, directorTurma: '' });
const classeNova = computed(() => classes.dados.value.find((c) => c.id === nova.classe));
const accao = useAccao();
async function criar() {
  const corpo = { ...nova, anoLectivo: anoId.value };
  for (const k of ['curso', 'sala', 'directorTurma']) if (!corpo[k]) delete corpo[k];
  if (!classeComCurso(classeNova.value)) delete corpo.curso;
  await accao.correr(() => recursoTurmas.criar(corpo), 'Turma criada.');
  if (!accao.erro.value) { mostrarForm.value = false; turmas.executar(); }
}

async function apagar(t) {
  await accao.correr(() => recursoTurmas.apagar(t.id), `Turma ${t.designacao} apagada.`);
  turmas.executar();
}

// Filtro que o aviso do início abre ligado (sem director de turma, cheias)
const route = useRoute();
const router = useRouter();
const filtro = computed(() => (FILTROS_TURMAS[route.query.filtro] ? route.query.filtro : ''));
const turmasFiltradas = computed(() => filtrarTurmas(turmas.dados.value, filtro.value));
// Só tira o filtro: dentro da Configuração, o separador fica
const mostrarTodas = () => router.replace({ query: { ...route.query, filtro: undefined } });

// Filtro «sem director de turma»: escolher o DT na própria linha e gravar todas de uma vez
const escolheDT = computed(() => filtro.value === 'sem-dt' && auth.temPerfil('director', 'subdirector_pedagogico', 'subdirector_administrativo'));
const escolhaDT = reactive({}); // { turmaId: professorId }
const dtPorGravar = computed(() => Object.entries(escolhaDT).filter(([, p]) => p));
async function gravarDT() {
  const lista = dtPorGravar.value;
  const n = lista.length;
  await accao.correr(async () => {
    for (const [id, professor] of lista) await recursoTurmas.actualizar(id, { directorTurma: professor });
    return true;
  }, n === 1 ? 'Director de turma gravado.' : `${n} directores de turma gravados.`);
  for (const id of Object.keys(escolhaDT)) delete escolhaDT[id];
  turmas.executar();
}

// Agrupar por classe
const grupos = computed(() => {
  const m = new Map();
  for (const t of turmasFiltradas.value) {
    const chave = t.designacao.split(' – ')[0].replace(/ [A-Z0-9]+$/, '');
    if (!m.has(chave)) m.set(chave, []);
    m.get(chave).push(t);
  }
  return [...m];
});
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
    <h2 v-if="separador" class="h5 mb-0">Turmas</h2>
    <h1 v-else class="h4 mb-0">{{ auth.perfil === 'professor' ? 'As minhas turmas' : 'Turmas' }}</h1>
    <div class="d-flex gap-2 align-items-center">
      <label for="ano" class="small">Ano lectivo</label>
      <select id="ano" v-model="anoId" class="form-select form-select-sm w-auto">
        <option v-for="a in anos.dados.value" :key="a.id" :value="a.id">{{ a.designacao }}{{ a.activo ? ' (activo)' : '' }}</option>
      </select>
      <button v-if="podeCriar" type="button" class="btn btn-primary btn-sm" @click="mostrarForm = !mostrarForm">{{ mostrarForm ? 'Cancelar' : 'Nova turma' }}</button>
    </div>
  </div>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <div v-if="filtro" class="alert alert-info d-flex flex-wrap align-items-center gap-2 py-2" role="status" data-filtro-turmas>
    <span class="me-auto">A mostrar só {{ FILTROS_TURMAS[filtro] }} ({{ turmasFiltradas.length }}).</span>
    <button v-if="escolheDT && dtPorGravar.length" type="button" class="btn btn-sm btn-primary" :disabled="accao.ocupado.value" @click="gravarDT">
      Gravar {{ dtPorGravar.length === 1 ? 'o director de turma' : `${dtPorGravar.length} directores de turma` }}
    </button>
    <button type="button" class="btn btn-sm btn-outline-secondary" @click="mostrarTodas">Mostrar todas</button>
  </div>
  <p v-if="semAutorizacao" class="alert alert-secondary small" role="note">O director não autorizou o seu perfil a criar turmas.
    Peça-lhe a autorização ou que crie a turma.</p>


  <form v-if="mostrarForm" class="card card-body shadow-sm mb-3" @submit.prevent="criar">
    <div class="row g-2">
      <div class="col-md-3"><label class="form-label" for="t-classe">Classe</label>
        <select id="t-classe" v-model="nova.classe" class="form-select" required>
          <option value="" disabled>—</option>
          <option v-for="c in classes.dados.value" :key="c.id" :value="c.id">{{ c.designacao }}</option>
        </select></div>
      <div v-if="classeComCurso(classeNova)" class="col-md-3"><label class="form-label" for="t-curso">Curso</label>
        <select id="t-curso" v-model="nova.curso" class="form-select" :required="classeNova?.ramo === 'tecnico_profissional'">
          <option value="">—</option>
          <option v-for="c in cursos.dados.value.filter((x) => x.ramo === classeNova.ramo)" :key="c.id" :value="c.id">{{ c.nome }}</option>
        </select></div>
      <div class="col-4 col-md-1"><label class="form-label" for="t-nome">Turma</label><input id="t-nome" v-model="nova.nome" class="form-control" required /></div>
      <div class="col-8 col-md-2"><label class="form-label" for="t-turno">Turno</label>
        <select id="t-turno" v-model="nova.turno" class="form-select"><option value="manha">Manhã</option><option value="tarde">Tarde</option><option value="noite">Noite</option></select></div>
      <div class="col-6 col-md-1"><label class="form-label" for="t-sala">Sala</label><input id="t-sala" v-model="nova.sala" class="form-control" /></div>
      <div class="col-6 col-md-2"><label class="form-label" for="t-cap">Capacidade</label><input id="t-cap" v-model.number="nova.capacidade" type="number" min="1" max="80" class="form-control" /></div>
      <div class="col-md-4"><label class="form-label" for="t-dt">Director(a) de turma</label>
        <select id="t-dt" v-model="nova.directorTurma" class="form-select">
          <option value="">—</option>
          <option v-for="p in professores.dados.value" :key="p.id" :value="p.id">{{ p.nome }}</option>
        </select></div>
    </div>
    <div class="mt-3"><button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value || !anoId">Criar turma</button></div>
  </form>

  <EstadoPedido :carregando="turmas.carregando.value || anos.carregando.value" :erro="turmas.erro.value ?? anos.erro.value"
                :vazio="turmasFiltradas.length === 0"
                :texto-vazio="filtro ? 'Nenhuma turma neste filtro.' : auth.perfil === 'professor' ? 'Ainda não tem turmas atribuídas neste ano lectivo.' : 'Não há turmas neste ano lectivo.'"
                @repetir="turmas.executar()">
    <section v-for="[classe, lista] in grupos" :key="classe" class="mb-3">
      <h2 class="h6 text-body-secondary">{{ classe }}</h2>
      <div class="list-group shadow-sm">
        <div v-for="t in lista" :key="t.id"
             class="list-group-item list-group-item-action position-relative d-flex flex-wrap justify-content-between align-items-center gap-2">
          <RouterLink :to="{ name: 'turma', params: { id: t.id } }" class="stretched-link text-reset text-decoration-none">
            {{ t.designacao }}<span v-if="auth.dirige(t.id)" class="badge text-bg-success ms-2">Director(a) de turma</span>
          </RouterLink>
          <span class="d-flex align-items-center gap-2">
            <span class="small text-body-secondary">{{ t.sala ?? '' }} · {{ t.totalAlunos }}/{{ t.capacidade }} alunos</span>
            <template v-if="escolheDT">
              <label class="visually-hidden" :for="`dt-${t.id}`">Director(a) de turma de {{ t.designacao }}</label>
              <select :id="`dt-${t.id}`" v-model="escolhaDT[t.id]" class="form-select form-select-sm w-auto position-relative z-2">
                <option :value="undefined">Escolher director(a) de turma</option>
                <option v-for="p in professores.dados.value" :key="p.id" :value="p.id">{{ p.nome }}</option>
              </select>
            </template>
            <!-- Só turmas sem alunos se podem apagar; o botão fica por cima da ligação -->
            <BotaoApagar v-if="gere && !t.totalAlunos" class="position-relative z-2" :nome="`a turma ${t.designacao}`"
                         aviso="As atribuições e as datas de provas da turma também são apagados. Só é possível se a turma não tiver alunos." :desactivado="accao.ocupado.value" @apagar="apagar(t)" />
          </span>
        </div>
      </div>
    </section>
  </EstadoPedido>
</template>
