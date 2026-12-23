<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { faltas as recursoFaltas } from '@/api/recursos/faltas.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { data as fData, hoje } from '@/util/formatar.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import FiltroRecolhivel from '@/components/FiltroRecolhivel.vue';
import RegistosPorEnviar from '@/components/RegistosPorEnviar.vue';
import { contarFila } from '@/offline/fila.js';
import { faltasPorEnviar } from '@/offline/porEnviar.js';
import { vigiarPorGravar } from '@/offline/estado.js';
import { CONFLITO_VERSAO } from '@/util/versaoGrelha.js';

const props = defineProps({ id: { type: String, required: true } });
const auth = useAutenticacao();
const route = useRoute();
const router = useRouter();
const accao = useAccao();

const turma = usePedido(() => recursoTurmas.obter(props.id));
const atribuicoes = usePedido(() => recursoTurmas.atribuicoes(props.id), { inicial: [] });
const minhas = computed(() => atribuicoes.dados.value.filter((a) => a.professor === auth.utilizador.professorId));
const ehDT = computed(() => auth.dirige(props.id));

// ---------------------------------------------------------------- Registo de faltas (professor)
const disciplina = ref(route.query.disciplina ?? '');
watch(minhas, (l) => { if (!disciplina.value && l.length === 1) disciplina.value = l[0].disciplina; });
watch(disciplina, (d) => router.replace({ query: d ? { disciplina: d } : {} }));
// Voltar/Avançar do navegador: a disciplina acompanha o endereço
watch(() => route.query.disciplina, (q) => { if ((q ?? '') !== disciplina.value) disciplina.value = q ?? ''; });
const dia = ref(hoje());
const siglaDisciplina = computed(() => minhas.value.find((a) => a.disciplina === disciplina.value)?.sigla ?? '');
const resumoFiltro = computed(() => [siglaDisciplina.value, fData(dia.value)].filter(Boolean).join(' · '));
const faltaram = ref(new Set());
const vermelhas = ref(new Map()); // matrícula → falta vermelha da aula
/** As faltas desta aula foram gravadas sem internet e ainda estão no telemóvel (não voltar a marcar). */
const aulaPorEnviar = ref(false);
const carregandoDia = ref(false);
// Versão das faltas da aula (como nas notas): a última alteração que se viu; se mudarem depois (noutro aparelho, ou
// a lista mostrada é a guardada por a rede estar lenta), o servidor recusa e a pessoa decide
const versaoAula = ref(null);
// Sem nenhuma falta à vista, a versão é a «aula sem faltas» (o servidor recusa se entretanto alguém as marcou)
const AULA_SEM_FALTAS = '1970-01-01T00:00:00.000Z';
const maiorVersao = (linhas) => linhas.map((f) => f.versaoAula).filter(Boolean).sort().at(-1) ?? AULA_SEM_FALTAS;
// O que está gravado (no servidor ou neste aparelho): o resto são alterações por gravar
const chaveLista = (s) => [...s].sort().join(',');
const gravadas = ref('');
const porGravar = computed(() => Boolean(disciplina.value) && !carregandoDia.value && chaveLista(faltaram.value) !== gravadas.value);
vigiarPorGravar(() => porGravar.value);
async function carregarDia() {
  if (!disciplina.value) return;
  carregandoDia.value = true;
  try {
    const todas = await recursoFaltas.daTurma(props.id);
    const doDia = todas.filter((f) => f.disciplina === disciplina.value && f.data === dia.value);
    faltaram.value = new Set(doDia.filter((f) => f.tipo !== 'disciplinar').map((f) => f.matricula));
    versaoAula.value = maiorVersao(doDia);
    vermelhas.value = new Map(doDia.filter((f) => f.tipo === 'disciplinar').map((f) => [f.matricula, f]));
    // O que foi gravado sem internet nesta aula e ainda está no telemóvel fica por cima do que veio do servidor
    const fila = faltasPorEnviar(await contarFila().catch(() => []), props.id, disciplina.value, dia.value);
    aulaPorEnviar.value = Boolean(fila.faltaram || fila.vermelhas.length);
    if (fila.faltaram) faltaram.value = fila.faltaram;
    for (const v of fila.vermelhas) vermelhas.value.set(v.matricula, v);
    gravadas.value = chaveLista(faltaram.value);
  } catch (e) {
    accao.erro.value = e;
  } finally {
    carregandoDia.value = false;
  }
}
watch([disciplina, dia], carregarDia, { immediate: true });
function alternar(m) {
  const s = new Set(faltaram.value);
  s.has(m) ? s.delete(m) : s.add(m);
  faltaram.value = s;
}
async function gravarFaltas(porCima = false) {
  const lista = [...faltaram.value].filter((m) => !vermelhas.value.has(m));
  const query = { data: dia.value, versao: porCima ? undefined : versaoAula.value ?? undefined };
  const r = await accao.correr(() => recursoFaltas.marcar(props.id, disciplina.value, lista, query),
    `Faltas de ${fData(dia.value)} gravadas.`);
  if (r) {
    faltaram.value = new Set(r.filter((f) => f.tipo !== 'disciplinar').map((f) => f.matricula));
    versaoAula.value = maiorVersao(r);
    if (verResumo.value) resumo.executar();
  }
  if (!r && accao.erro.value?.codigo === CONFLITO_VERSAO) {
    if (confirm(`${accao.erro.value.message}\n\nOK: gravar a sua lista por cima.\nCancelar: ver as faltas actuais desta aula.`)) return gravarFaltas(true);
    await carregarDia();
    return undefined;
  }
  // Sem internet (sem resposta e sem erro): ficou na fila do telemóvel
  aulaPorEnviar.value = r ? false : !accao.erro.value || aulaPorEnviar.value;
  if (r || !accao.erro.value) gravadas.value = chaveLista(faltaram.value);
  return r;
}
async function faltaVermelha(a) {
  const ocorrencia = prompt(`Falta vermelha (disciplinar) de ${a.nome} em ${fData(dia.value)}.\nDescreva a ocorrência (o encarregado é avisado no portal):`);
  if (!ocorrencia || ocorrencia.trim().length < 3) return;
  const f = await accao.correr(() => recursoFaltas.marcarDisciplinar(props.id, disciplina.value,
    { matricula: a.matricula, data: dia.value, ocorrencia: ocorrencia.trim() }), `Falta vermelha registada para ${a.nome}.`);
  if (f) { await carregarDia(); if (verResumo.value) { resumo.executar(); disciplinares.executar(); } }
  else if (!accao.erro.value) await carregarDia(); // sem internet: aparece já como «por enviar»
}

// ---------------------------------------------------------------- Resumo e justificação (director de turma e director)
const verResumo = computed(() => ehDT.value || auth.pedagogica);
const trimestre = ref(1);
const resumo = usePedido(() => (verResumo.value ? recursoFaltas.resumo(props.id, { trimestre: trimestre.value }) : Promise.resolve([])), { inicial: [] });
const porJustificar = usePedido(() => (ehDT.value ? recursoFaltas.daTurma(props.id, { trimestre: trimestre.value }) : Promise.resolve([])), { inicial: [] });
const disciplinares = usePedido(() => (verResumo.value ? recursoFaltas.daTurma(props.id, { trimestre: trimestre.value }) : Promise.resolve([])), { inicial: [] });
const listaVermelhas = computed(() => disciplinares.dados.value.filter((f) => f.tipo === 'disciplinar'));
watch(trimestre, () => { resumo.executar(); porJustificar.executar(); disciplinares.executar(); });
async function anularVermelha(f) {
  const motivo = prompt(`Anular a falta vermelha de ${f.aluno.nome} (${f.sigla}, ${fData(f.data)})? Indique o motivo:`);
  if (!motivo || motivo.trim().length < 3) return;
  if (await accao.correr(() => recursoFaltas.anular(f.id, { motivo: motivo.trim() }), 'Falta vermelha anulada.')) { resumo.executar(); disciplinares.executar(); }
}
const injustificadas = computed(() => porJustificar.dados.value.filter((f) => f.estado === 'injustificada' && f.tipo !== 'disciplinar'));
async function justificar(f) {
  const motivo = prompt(`Motivo da falta de ${f.aluno.nome} a ${f.sigla} (${fData(f.data)}):`);
  if (!motivo) return;
  await accao.correr(() => recursoFaltas.justificar(f.id, { motivo }), 'Falta justificada.');
  resumo.executar();
  porJustificar.executar();
}
</script>

<template>
  <RouterLink :to="{ name: 'turma', params: { id } }" class="small">&larr; Turma</RouterLink>
  <h1 class="h4 my-2">Faltas<template v-if="turma.dados.value"> · {{ turma.dados.value.designacao }}</template></h1>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <RegistosPorEnviar :caminhos="[`/turmas/${id}`]" />

  <section v-if="minhas.length" class="card shadow-sm mb-3" aria-labelledby="t-registo">
    <div class="card-header"><h2 id="t-registo" class="h6 mb-0">Registar faltas de uma aula</h2></div>
    <div class="card-body">
      <FiltroRecolhivel titulo="Aula" :resumo="resumoFiltro">
        <div class="row g-2">
          <div class="col-6 col-md-3"><label class="form-label" for="f-disc">Disciplina</label>
            <select id="f-disc" v-model="disciplina" class="form-select">
              <option value="" disabled>—</option>
              <option v-for="a in minhas" :key="a.disciplina" :value="a.disciplina">{{ a.sigla }}</option>
            </select></div>
          <div class="col-6 col-md-3"><label class="form-label" for="f-dia">Data da aula</label>
            <input id="f-dia" v-model="dia" type="date" class="form-control" :max="hoje()" /></div>
        </div>
      </FiltroRecolhivel>
      <EstadoPedido :carregando="carregandoDia || turma.carregando.value" :erro="turma.erro.value">
        <template v-if="disciplina && turma.dados.value">
          <p class="small text-body-secondary mb-2">Marque os alunos que <strong>faltaram</strong>. Desmarcar anula a falta.
            A <strong>falta vermelha</strong> é por indisciplina: fica registada logo, com a ocorrência, e o encarregado é avisado.</p>
          <!-- Um cartão por aluno: toca-se em toda a linha para marcar a falta; o estado fica escrito à direita -->
          <ol class="lista-presencas list-unstyled mb-2">
            <li v-for="(a, i) in turma.dados.value.alunos" :key="a.matricula" class="presenca"
                :class="{ faltou: faltaram.has(a.matricula) || vermelhas.has(a.matricula) }">
              <input :id="`fa-${a.matricula}`" class="form-check-input m-0 flex-none" type="checkbox" :disabled="vermelhas.has(a.matricula)"
                     :checked="faltaram.has(a.matricula) || vermelhas.has(a.matricula)" @change="alternar(a.matricula)" />
              <label class="presenca-nome" :for="`fa-${a.matricula}`"><span class="numero" aria-hidden="true">{{ i + 1 }}</span>{{ a.nome }}</label>
              <span class="presenca-estado" aria-hidden="true">{{ faltaram.has(a.matricula) || vermelhas.has(a.matricula) ? 'Faltou' : 'Presente' }}</span>
              <span v-if="vermelhas.has(a.matricula)" class="badge text-bg-danger" :title="vermelhas.get(a.matricula).ocorrencia">Falta vermelha<template v-if="vermelhas.get(a.matricula).porEnviar"> · por enviar</template></span>
              <button v-else type="button" class="btn btn-sm btn-outline-danger" :aria-label="`Falta vermelha a ${a.nome}`" @click="faltaVermelha(a)">Falta vermelha</button>
            </li>
          </ol>
          <button type="button" class="btn btn-primary" :disabled="accao.ocupado.value" @click="gravarFaltas()">
            Gravar ({{ faltaram.size }} {{ faltaram.size === 1 ? 'falta' : 'faltas' }})
          </button>
          <span v-if="aulaPorEnviar" class="badge text-bg-info ms-2" data-aula-por-enviar>Faltas desta aula por enviar</span>
        </template>
      </EstadoPedido>
    </div>
  </section>

  <section v-if="verResumo" aria-labelledby="t-resumo">
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
      <h2 id="t-resumo" class="h6 mb-0">Resumo do trimestre</h2>
      <select v-model.number="trimestre" class="form-select form-select-sm w-auto" aria-label="Trimestre">
        <option :value="1">1.º trimestre</option><option :value="2">2.º trimestre</option><option :value="3">3.º trimestre</option>
      </select>
    </div>
    <EstadoPedido :carregando="resumo.carregando.value" :erro="resumo.erro.value" @repetir="resumo.executar()">
      <div class="table-responsive card shadow-sm mb-3">
        <table class="table table-sm mb-0">
          <thead><tr><th>Aluno</th><th>Por disciplina (justificadas / injustificadas · V = vermelhas)</th></tr></thead>
          <tbody>
            <tr v-for="l in resumo.dados.value" :key="l.aluno.id">
              <td>{{ l.aluno.nome }}</td>
              <td>
                <span v-if="!l.porDisciplina.length" class="text-body-secondary small">Sem faltas</span>
                <span v-for="d in l.porDisciplina" :key="d.disciplina" class="badge text-bg-light border me-1">
                  {{ d.disciplina }}: {{ d.justificadas }} / <span :class="{ 'text-danger': d.injustificadas }">{{ d.injustificadas }}</span>
                  <span v-if="d.disciplinares" class="text-danger" :title="`${d.disciplinares} falta(s) vermelha(s)`"> · {{ d.disciplinares }}V</span>
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </EstadoPedido>

    <template v-if="listaVermelhas.length">
      <h2 class="h6">Faltas vermelhas (disciplinares)</h2>
      <ul class="list-group shadow-sm mb-3">
        <li v-for="f in listaVermelhas" :key="f.id" class="list-group-item d-flex flex-wrap justify-content-between align-items-center gap-2">
          <span>{{ f.aluno.nome }} · {{ f.sigla }} · {{ fData(f.data) }}<br /><span class="small text-body-secondary">{{ f.ocorrencia }}</span></span>
          <button v-if="auth.pedagogica" type="button" class="btn btn-sm btn-outline-danger" @click="anularVermelha(f)">Anular</button>
        </li>
      </ul>
    </template>

    <template v-if="ehDT">
      <h2 class="h6">Faltas por justificar</h2>
      <EstadoPedido :carregando="porJustificar.carregando.value" :erro="porJustificar.erro.value" :vazio="injustificadas.length === 0"
                    texto-vazio="Não há faltas por justificar neste trimestre." @repetir="porJustificar.executar()">
        <ul class="list-group shadow-sm">
          <li v-for="f in injustificadas" :key="f.id" class="list-group-item d-flex justify-content-between align-items-center">
            <span>{{ f.aluno.nome }} · {{ f.sigla }} · {{ fData(f.data) }}</span>
            <button type="button" class="btn btn-sm btn-outline-primary" @click="justificar(f)">Justificar</button>
          </li>
        </ul>
      </EstadoPedido>
    </template>
  </section>
</template>

<style scoped>
.lista-presencas { border: 1px solid var(--ge-borda); border-radius: 0.875rem; overflow: hidden; }
.presenca {
  display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.75rem; min-height: 56px; padding: 0.5rem 1rem;
  border-bottom: 1px solid var(--ge-borda); background: var(--bs-body-bg);
}
.presenca:nth-child(even) { background: var(--ge-zebra); }
.presenca:last-child { border-bottom: 0; }
.presenca .form-check-input { width: 1.5rem; height: 1.5rem; }
.presenca-nome { flex: 1 1 10rem; min-width: 0; padding-block: 0.5rem; cursor: pointer; font-size: var(--ge-fs-16); }
.numero { display: inline-block; width: 1.75rem; color: var(--bs-secondary-color); font-size: var(--ge-fs-14); }
.presenca-estado {
  flex: none; padding: 0.2rem 0.7rem; border-radius: 999px; font-size: var(--ge-fs-14); font-weight: 600;
  background: #e8f5e9; color: #1b5e20;
}
.presenca.faltou { background: var(--bs-danger-bg-subtle); }
.presenca.faltou .presenca-estado { background: var(--bs-danger); color: #fff; }
:root[data-bs-theme='dark'] .presenca-estado { background: #173d2a; color: #9fdcbb; }
/* Telemóvel: o nome numa linha e, por baixo, o estado e a falta vermelha */
@media (max-width: 575.98px) {
  .presenca { padding: 0.6rem 0.75rem; }
  .presenca-nome { flex-basis: calc(100% - 2.5rem); }
  .presenca-estado { margin-left: 2.25rem; }
}
</style>
