<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/api/cliente.js';
import { professores as recursoProfessores } from '@/api/recursos/academico.js';
import { encarregados as recursoEncarregados } from '@/api/recursos/alunos.js';
import { faltas as recursoFaltas } from '@/api/recursos/faltas.js';
import { conselho as recursoConselho } from '@/api/recursos/conselho.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { pautas } from '@/api/recursos/notas.js';
import { useAccao, usePedido } from '@/composables/usePedido.js';
import { data as fData, nota1 } from '@/util/formatar.js';
import { corDisciplina } from '@/util/disciplinas.js';
import { ESTADOS_TRIMESTRE } from '@/util/mapaGeral.js';
import { ESTADOS_ACESSO, ligacaoWhatsApp, mensagemAcesso, telefoneLegivel } from '@/util/acessoPortal.js';
import { SEPARADORES, emFaltaTexto, estadoLancamento, percentagem, tendencia } from '@/util/direccaoTurma.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import CartaoDireccaoTurma from '@/components/CartaoDireccaoTurma.vue';
import AcessosTurma from '@/components/AcessosTurma.vue';
import IconeMenu from '@/components/IconeMenu.vue';

// Painel do director de turma: uma turma de cada vez, com separadores guardados no endereço
// (?turma=&separador=&trimestre=): Resumo · Notas · Faltas · Alunos · Conselho.
const route = useRoute();
const router = useRouter();
const accao = useAccao();

const area = usePedido(() => recursoProfessores.eu());
const turmas = computed(() => (area.dados.value?.turmas ?? []).filter((t) => t.ehDirectorTurma));
const q = computed(() => route.query);
const turma = computed(() => turmas.value.find((t) => t.id === q.value.turma));
// Com uma só turma, abre-a logo; uma turma que já não dirige volta à lista
watch(turmas, (lista) => {
  if (!q.value.turma && lista.length === 1) router.replace({ query: { turma: lista[0].id } });
  else if (q.value.turma && lista.length && !turma.value) router.replace({ query: {} });
}, { immediate: true });

const separador = computed(() => (SEPARADORES.some((s) => s.id === q.value.separador) ? q.value.separador : 'resumo'));
const trimestrePedido = computed(() => Number(q.value.trimestre) || undefined);
const mudar = (extra) => router.replace({ query: { ...q.value, ...extra } });
function abrir(id, foco = false) {
  if (id !== separador.value) mudar({ separador: id === 'resumo' ? undefined : id });
  if (foco) setTimeout(() => document.getElementById(`sep-${id}`)?.focus());
}
function teclaSeparador(e) {
  const ids = SEPARADORES.map((s) => s.id);
  const i = ids.indexOf(separador.value);
  const novo = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: ids.length - 1 }[e.key];
  if (novo === undefined) return;
  e.preventDefault();
  abrir(ids[(novo + ids.length) % ids.length], true);
}

// ------------------------------------------------------------------ Painel (resumo, notas, risco)
const painel = usePedido(() => recursoTurmas.direccao(turma.value.id, trimestrePedido.value ? { trimestre: trimestrePedido.value } : undefined),
  { imediato: false });
watch(() => [turma.value?.id, trimestrePedido.value], ([id]) => { if (id) painel.executar(); }, { immediate: true });
/** Só os dados da turma aberta (ao mudar de turma, os da anterior não aparecem). */
const p = computed(() => (painel.dados.value?.turma.id === turma.value?.id ? painel.dados.value : null));
const n = computed(() => p.value?.trimestre);
const estadoTri = computed(() => estadoLancamento(p.value));
const numerica = computed(() => p.value?.turma.avaliacao === 'numerica');
const minima = computed(() => p.value?.turma.notaMinimaAprovacao ?? 10);

async function publicar() {
  if (!confirm(`Publicar as notas do ${n.value}.º trimestre? Depois disso, os professores já não as podem alterar e os encarregados passam a vê-las no portal.`)) return;
  const r = await accao.correr(() => pautas.publicarTrimestre(turma.value.id, n.value),
    `${n.value}.º trimestre publicado. Os encarregados já podem ver as notas.`);
  if (r) painel.executar();
}

// ------------------------------------------------------------------ Faltas (carregam ao abrir o separador)
const faltas = usePedido(() => recursoFaltas.daTurma(turma.value.id, { trimestre: n.value }), { inicial: [], imediato: false });
const porJustificar = computed(() => faltas.dados.value.filter((f) => f.estado === 'injustificada' && f.tipo !== 'disciplinar'));
const vermelhas = computed(() => faltas.dados.value.filter((f) => f.tipo === 'disciplinar'));
const justificadas = computed(() => faltas.dados.value.filter((f) => f.estado === 'justificada'));
const aJustificar = ref(null);
const motivo = ref('');
async function abrirJustificar(f) {
  aJustificar.value = f.id;
  motivo.value = '';
  await nextTick();
  document.getElementById(`motivo-${f.id}`)?.focus();
}
async function justificar(f) {
  if (motivo.value.trim().length < 3) return;
  const r = await accao.correr(() => recursoFaltas.justificar(f.id, { motivo: motivo.value.trim() }),
    `Falta de ${f.aluno.nome} a ${f.sigla} justificada.`);
  if (!r) return;
  aJustificar.value = null;
  faltas.executar();
  painel.executar();
}

// ------------------------------------------------------------------ Alunos e encarregados
const contactos = usePedido(() => recursoTurmas.encarregados(turma.value.id), { imediato: false });
const codigos = ref({});
async function gerarCodigo(e) {
  const f = await accao.correr(() => recursoEncarregados.codigoAcesso(e.id), `Conta activa para ${e.nome}.`);
  if (!f) return;
  codigos.value = { ...codigos.value, [e.id]: f };
  contactos.executar();
}
// Encarregado sem telemóvel: o sistema cria o utilizador (n.º de processo do educando + dois algarismos)
async function criarUtilizador(e, alunoId) {
  const f = await accao.correr(() => recursoEncarregados.criarUtilizadorPortal(e.id, { aluno: alunoId }), `Utilizador criado para ${e.nome}.`);
  if (!f) return;
  codigos.value = { ...codigos.value, [e.id]: f };
  contactos.executar();
}
const listaPdf = () => accao.correr(() => recursoTurmas.encarregadosPdf(turma.value.id,
  `reuniao-encarregados-${turma.value.designacao.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')}.pdf`));

// ------------------------------------------------------------------ Conselho de notas
const conselho = usePedido(() => recursoConselho.obter(turma.value.id), { imediato: false });
const ESTADOS_CONSELHO = {
  por_abrir: { texto: 'Por realizar', classe: 'text-bg-secondary' },
  aberto: { texto: 'Acta aberta', classe: 'text-bg-warning' },
  fechado: { texto: 'Acta fechada', classe: 'text-bg-success' },
};
const situacoes = computed(() => {
  const r = { transita: 0, nao_transita: 0, pendente: 0 };
  for (const l of conselho.dados.value?.linhas ?? []) r[l.situacao] += 1;
  return r;
});

// Cada separador carrega os seus dados quando se abre (e de novo ao mudar de turma ou de trimestre)
watch(() => [separador.value, p.value?.turma.id, n.value], ([s, id]) => {
  if (!id) return;
  aJustificar.value = null;
  if (s === 'faltas') faltas.executar();
  if (s === 'alunos') contactos.executar();
  if (s === 'conselho' && numerica.value) conselho.executar();
}, { immediate: true });

const professorDe = (id) => p.value?.lancamento?.disciplinas.find((d) => d.id === id)?.professor;
const largura = (d) => `${percentagem(d.comMedia, d.alunos) ?? 0}%`;
</script>

<template>
  <EstadoPedido :carregando="area.carregando.value" :erro="area.erro.value" :vazio="turmas.length === 0"
                texto-vazio="Não é director(a) de nenhuma turma no ano lectivo activo." @repetir="area.executar()">
    <!-- 1. Escolher a turma (só quando dirige mais do que uma) -->
    <template v-if="!turma">
      <h1 class="h4 mb-1">Direcção de turma</h1>
      <p class="text-body-secondary mb-3">Escolha a turma.</p>
      <div class="row g-3">
        <div v-for="t in turmas" :key="t.id" class="col-12 col-md-6 col-xl-4">
          <CartaoDireccaoTurma :turma="t" />
        </div>
      </div>
    </template>

    <!-- 2. A turma, com separadores -->
    <template v-else>
      <button v-if="turmas.length > 1" type="button" class="btn btn-link px-0 mb-1 voltar" @click="router.push({ query: {} })">← Turmas</button>
      <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-3">
        <div>
          <h1 class="h4 mb-0">Direcção de turma · {{ turma.designacao }}</h1>
          <p class="text-body-secondary mb-0">{{ turma.totalAlunos }} alunos<template v-if="p?.turma.sala"> · {{ p.turma.sala }}</template></p>
        </div>
        <!-- Trimestre em foco (o primeiro por publicar, se não se escolher outro) -->
        <div v-if="p?.lancamento" class="btn-group btn-group-sm trimestres" role="group" aria-label="Trimestre">
          <button v-for="t in p.trimestres" :key="t.numero" type="button" class="btn" :data-trimestre="t.numero"
                  :class="t.numero === n ? 'btn-primary' : 'btn-outline-primary'" :aria-pressed="t.numero === n"
                  :title="ESTADOS_TRIMESTRE[t.estado].descricao" @click="mudar({ trimestre: t.numero })">
            {{ t.numero }}.º T<span class="estado-tri" :class="`e-${t.estado}`" aria-hidden="true"></span>
            <span class="visually-hidden">({{ ESTADOS_TRIMESTRE[t.estado].texto }})</span>
          </button>
        </div>
      </div>

      <ul class="nav nav-tabs separadores mb-3" role="tablist" aria-label="Direcção de turma" @keydown="teclaSeparador">
        <li v-for="sep in SEPARADORES" :key="sep.id" class="nav-item" role="presentation">
          <button :id="`sep-${sep.id}`" type="button" class="nav-link" :class="{ active: separador === sep.id }" role="tab"
                  :aria-selected="separador === sep.id" :aria-controls="`painel-${sep.id}`" :tabindex="separador === sep.id ? 0 : -1"
                  @click="abrir(sep.id)">
            {{ sep.texto }}
            <span v-if="sep.id === 'resumo' && p?.emRisco.length" class="badge rounded-pill text-bg-danger" :title="`${p.emRisco.length} em risco`">{{ p.emRisco.length }}</span>
            <span v-if="sep.id === 'faltas' && p?.faltas.porJustificar" class="badge rounded-pill text-bg-warning" :title="`${p.faltas.porJustificar} por justificar`">{{ p.faltas.porJustificar }}</span>
          </button>
        </li>
      </ul>

      <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

      <EstadoPedido :carregando="painel.carregando.value && !p" :erro="painel.erro.value" @repetir="painel.executar()">
        <div v-if="p" :id="`painel-${separador}`" role="tabpanel" :aria-labelledby="`sep-${separador}`">
          <!-- ======================================================== Resumo -->
          <template v-if="separador === 'resumo'">
            <div class="indicadores mb-3">
              <div class="indicador"><span class="valor">{{ p.turma.totalAlunos }}</span>Alunos</div>
              <div v-if="p.lancamento" class="indicador">
                <span class="valor" :class="p.lancamento.emFalta ? 'text-warning-emphasis' : 'text-success'">{{ p.lancamento.emFalta }}</span>Notas por lançar
              </div>
              <button type="button" class="indicador text-start" @click="abrir('faltas')">
                <span class="valor" :class="{ 'text-warning-emphasis': p.faltas.porJustificar }">{{ p.faltas.porJustificar }}</span>Faltas por justificar
              </button>
              <div class="indicador"><span class="valor" :class="{ 'text-danger': p.emRisco.length }">{{ p.emRisco.length }}</span>Alunos em risco</div>
            </div>

            <div class="row g-3">
              <!-- Estado do trimestre: quem falta lançar e publicar -->
              <div v-if="p.lancamento" class="col-12 col-xl-7">
                <div class="card shadow-sm h-100" data-lancamento>
                  <div class="card-header d-flex justify-content-between align-items-center gap-2">
                    <span>Lançamento do {{ n }}.º trimestre</span>
                    <span class="badge" :class="ESTADOS_TRIMESTRE[p.estado].classe">{{ ESTADOS_TRIMESTRE[p.estado].texto }}</span>
                  </div>
                  <ul v-if="p.lancamento.disciplinas.length" class="list-group list-group-flush">
                    <li v-for="d in p.lancamento.disciplinas" :key="d.id" class="list-group-item disciplina-linha" :data-disciplina="d.sigla">
                      <span class="pastilha" :class="corDisciplina(d.sigla)">{{ d.sigla }}</span>
                      <span class="min-w-0">
                        <span class="d-block fw-semibold text-truncate">{{ d.nome }}<span v-if="d.chave" class="text-body-secondary fw-normal" title="Disciplina-chave"> *</span></span>
                        <span class="d-block small text-body-secondary text-truncate">{{ d.professor ?? 'Sem professor atribuído' }}</span>
                      </span>
                      <span class="progresso" role="progressbar" :aria-valuenow="d.comMedia" aria-valuemin="0" :aria-valuemax="d.alunos"
                            :aria-label="`${d.sigla}: ${d.comMedia} de ${d.alunos} alunos com MT`">
                        <span :class="d.emFalta ? 'bg-warning' : 'bg-success'" :style="{ width: largura(d) }"></span>
                      </span>
                      <span class="small text-end conta" :class="d.emFalta ? 'text-warning-emphasis fw-semibold' : 'text-success'">
                        {{ d.emFalta ? `faltam ${d.emFalta}` : `${d.comMedia}/${d.alunos} ✓` }}</span>
                    </li>
                  </ul>
                  <div v-else class="card-body small">
                    Avaliações descritivas: <strong>{{ p.lancamento.alunos - p.lancamento.emFalta }}</strong> de {{ p.lancamento.alunos }} alunos.
                  </div>
                  <div class="card-footer d-flex flex-wrap align-items-center gap-2">
                    <template v-if="p.estado === 'publicado'">
                      <span class="small text-success fw-semibold">Publicado. Os encarregados já vêem as notas no portal.</span>
                    </template>
                    <template v-else-if="p.podePublicar">
                      <button type="button" class="btn btn-sm btn-primary" :disabled="accao.ocupado.value || !p.lancamento.podePublicar"
                              data-publicar @click="publicar">Publicar o {{ n }}.º trimestre</button>
                      <span v-if="!p.lancamento.podePublicar" class="small text-body-secondary">
                        Para publicar falta lançar: {{ emFaltaTexto(p.lancamento) || `${p.lancamento.emFalta} avaliações` }}.</span>
                      <span v-else class="small text-success">{{ estadoTri.texto }}.</span>
                    </template>
                    <RouterLink class="btn btn-sm btn-outline-primary ms-auto" :to="{ name: 'pautas', params: { id: turma.id } }">Pautas</RouterLink>
                  </div>
                </div>
              </div>

              <!-- Alunos em risco -->
              <div :class="p.lancamento ? 'col-12 col-xl-5' : 'col-12'">
                <div class="card shadow-sm h-100" data-em-risco>
                  <div class="card-header">Alunos em risco no {{ n }}.º trimestre</div>
                  <ul v-if="p.emRisco.length" class="list-group list-group-flush">
                    <li v-for="r in p.emRisco" :key="r.aluno.id" class="list-group-item">
                      <RouterLink :to="{ name: 'aluno', params: { id: r.aluno.id } }" class="fw-semibold">{{ r.aluno.nome }}</RouterLink>
                      <ul class="motivos small mb-0">
                        <li v-for="m in r.motivos" :key="m">{{ m }}</li>
                      </ul>
                    </li>
                  </ul>
                  <div v-else class="card-body small text-success">Nenhum aluno em risco neste trimestre.</div>
                  <div class="card-footer small text-body-secondary">
                    Um alerta, não uma decisão: as regras da transição aplicadas às MT do trimestre
                    ({{ p.turma.classeDeExame ? 'na classe de exame, qualquer negativa' : 'negativas a mais, nota muito baixa ou negativa numa disciplina-chave' }}),
                    {{ p.faltas.limite }} ou mais faltas injustificadas numa disciplina e faltas vermelhas.
                  </div>
                </div>
              </div>
            </div>
          </template>

          <!-- ======================================================== Notas: aproveitamento por disciplina -->
          <template v-else-if="separador === 'notas'">
            <div v-if="!numerica" class="card card-body shadow-sm">Esta turma não tem notas numéricas por trimestre.</div>
            <div v-else class="card shadow-sm" data-aproveitamento>
              <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
                <span>Aproveitamento por disciplina</span>
                <span class="d-flex gap-2">
                  <RouterLink class="btn btn-sm btn-outline-primary" :to="{ name: 'pautas', params: { id: turma.id } }">Pautas</RouterLink>
                  <RouterLink class="btn btn-sm btn-outline-primary" :to="{ name: 'ranking', params: { id: turma.id } }">Ranking</RouterLink>
                </span>
              </div>
              <div class="table-responsive">
                <table class="table align-middle mb-0 aproveitamento">
                  <caption class="visually-hidden">Média e percentagem de positivas por disciplina em cada trimestre</caption>
                  <thead>
                    <tr>
                      <th scope="col">Disciplina</th>
                      <th v-for="k in 3" :key="k" scope="col" class="text-center" :class="{ actual: k === n }">{{ k }}.º trimestre</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="d in p.aproveitamento" :key="d.id">
                      <th scope="row">
                        <span class="pastilha me-2" :class="corDisciplina(d.sigla)">{{ d.sigla }}</span>
                        <span class="fw-semibold">{{ d.nome }}</span>
                        <span class="d-block small text-body-secondary fw-normal">{{ professorDe(d.id) ?? 'Sem professor' }}</span>
                      </th>
                      <td v-for="t in d.trimestres" :key="t.numero" class="text-center" :class="{ actual: t.numero === n }">
                        <template v-if="t.avaliados">
                          <span class="fw-bold" :class="{ 'text-danger': t.media < minima }">{{ nota1(t.media) }}</span>
                          <span v-if="tendencia(d.trimestres, t.numero)" class="small ms-1" :class="tendencia(d.trimestres, t.numero).classe"
                                :title="`Diferença para o trimestre anterior: ${nota1(tendencia(d.trimestres, t.numero).diferenca)}`">
                            {{ tendencia(d.trimestres, t.numero).sinal }}</span>
                          <span class="barra" :title="`${t.positivas} de ${t.avaliados} positivas`">
                            <span :class="percentagem(t.positivas, t.avaliados) < 50 ? 'bg-danger' : 'bg-success'"
                                  :style="{ width: `${percentagem(t.positivas, t.avaliados)}%` }"></span>
                          </span>
                          <span class="small text-body-secondary">{{ percentagem(t.positivas, t.avaliados) }}% positivas</span>
                        </template>
                        <span v-else class="text-body-secondary">—</span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div class="card-footer small text-body-secondary">Média das MT lançadas (publicadas ou não) e percentagem de alunos com positiva. ▲ ▼ comparam com o trimestre anterior.</div>
            </div>
          </template>

          <!-- ======================================================== Faltas -->
          <template v-else-if="separador === 'faltas'">
            <EstadoPedido :carregando="faltas.carregando.value" :erro="faltas.erro.value" @repetir="faltas.executar()">
              <div class="card shadow-sm mb-3" data-por-justificar>
                <div class="card-header d-flex justify-content-between align-items-center gap-2">
                  <span>Por justificar no {{ n }}.º trimestre</span>
                  <RouterLink class="btn btn-sm btn-outline-primary" :to="{ name: 'faltas', params: { id: turma.id } }">Todas as faltas</RouterLink>
                </div>
                <ul v-if="porJustificar.length" class="list-group list-group-flush">
                  <li v-for="f in porJustificar" :key="f.id" class="list-group-item">
                    <div class="d-flex flex-wrap align-items-center gap-2">
                      <span class="pastilha" :class="corDisciplina(f.sigla)">{{ f.sigla }}</span>
                      <span class="flex-grow-1"><strong>{{ f.aluno.nome }}</strong> <span class="text-body-secondary small">· {{ fData(f.data) }}</span></span>
                      <button v-if="aJustificar !== f.id" type="button" class="btn btn-sm btn-outline-primary" @click="abrirJustificar(f)">Justificar</button>
                    </div>
                    <form v-if="aJustificar === f.id" class="d-flex flex-wrap gap-2 mt-2" @submit.prevent="justificar(f)">
                      <label class="visually-hidden" :for="`motivo-${f.id}`">Motivo</label>
                      <input :id="`motivo-${f.id}`" v-model="motivo" class="form-control form-control-sm flex-grow-1" style="min-width: 12rem"
                             maxlength="500" placeholder="Motivo (ex.: doença, com atestado)" required minlength="3" />
                      <button type="submit" class="btn btn-sm btn-primary" :disabled="accao.ocupado.value || motivo.trim().length < 3">Guardar</button>
                      <button type="button" class="btn btn-sm btn-link" @click="aJustificar = null">Cancelar</button>
                    </form>
                  </li>
                </ul>
                <div v-else class="card-body small text-success">Não há faltas por justificar neste trimestre.</div>
              </div>

              <div class="row g-3">
                <div class="col-12 col-lg-6">
                  <div class="card shadow-sm h-100">
                    <div class="card-header">Faltas vermelhas (disciplinares)</div>
                    <ul v-if="vermelhas.length" class="list-group list-group-flush small">
                      <li v-for="f in vermelhas" :key="f.id" class="list-group-item">
                        <strong>{{ f.aluno.nome }}</strong> · {{ f.sigla }} · {{ fData(f.data) }}
                        <span class="d-block text-body-secondary">{{ f.ocorrencia }}</span>
                      </li>
                    </ul>
                    <div v-else class="card-body small text-body-secondary">Nenhuma neste trimestre.</div>
                    <div class="card-footer small text-body-secondary">Não se justificam; só o director da escola as anula.</div>
                  </div>
                </div>
                <div class="col-12 col-lg-6">
                  <div class="card shadow-sm h-100">
                    <div class="card-header">Justificadas</div>
                    <ul v-if="justificadas.length" class="list-group list-group-flush small">
                      <li v-for="f in justificadas" :key="f.id" class="list-group-item">
                        <strong>{{ f.aluno.nome }}</strong> · {{ f.sigla }} · {{ fData(f.data) }}
                        <span class="d-block text-body-secondary">{{ f.motivo }}</span>
                      </li>
                    </ul>
                    <div v-else class="card-body small text-body-secondary">Nenhuma neste trimestre.</div>
                  </div>
                </div>
              </div>
            </EstadoPedido>
          </template>

          <!-- ======================================================== Alunos e encarregados -->
          <template v-else-if="separador === 'alunos'">
            <div class="row g-3">
              <div class="col-12 col-xl-8">
                <div class="card shadow-sm" data-contactos>
                  <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
                    <span>Alunos e encarregados</span>
                    <button type="button" class="btn btn-sm btn-primary d-inline-flex align-items-center gap-2" :disabled="accao.ocupado.value"
                            data-lista-reuniao @click="listaPdf">
                      <IconeMenu nome="imprimir" :tamanho="14" />Lista para a reunião de pais (PDF)</button>
                  </div>
                  <EstadoPedido :carregando="contactos.carregando.value && !contactos.dados.value" :erro="contactos.erro.value" @repetir="contactos.executar()">
                    <ul v-if="contactos.dados.value" class="list-group list-group-flush">
                      <li v-for="(a, i) in contactos.dados.value.alunos" :key="a.id" class="list-group-item" :data-aluno="a.nome">
                        <div class="d-flex flex-wrap justify-content-between gap-2">
                          <span>
                            <span class="text-body-secondary small me-1">{{ i + 1 }}.</span>
                            <RouterLink :to="{ name: 'aluno', params: { id: a.id } }" class="fw-semibold">{{ a.nome }}</RouterLink>
                            <span class="text-body-secondary small ms-1">{{ a.numeroProcesso }}</span>
                          </span>
                          <span v-if="p.emRisco.some((r) => r.aluno.id === a.id)" class="badge text-bg-danger align-self-center">em risco</span>
                        </div>
                        <p v-if="!a.encarregados.length" class="small text-danger mb-0 mt-1">Sem encarregado registado (fale com a secretaria).</p>
                        <div v-for="e in a.encarregados" :key="e.id" class="encarregado small">
                          <span class="flex-grow-1 min-w-0">
                            {{ e.nome }}<span v-if="e.parentesco && !/^encarregad/i.test(e.parentesco)" class="text-body-secondary"> ({{ e.parentesco }})</span>
                            <span class="badge ms-1" :class="ESTADOS_ACESSO[e.estadoAcesso].classe">{{ ESTADOS_ACESSO[e.estadoAcesso].texto }}</span>
                          </span>
                          <span v-if="e.telefoneNormalizado" class="d-flex flex-wrap gap-1">
                            <a class="btn btn-sm btn-outline-secondary" :href="`tel:+${e.telefoneNormalizado}`" :title="`Ligar para ${e.nome}`">
                              {{ telefoneLegivel(e.telefoneNormalizado) || e.telefone }}</a>
                            <a class="btn btn-sm btn-outline-success" :href="`https://wa.me/${e.telefoneNormalizado}`" target="_blank" rel="noopener"
                               :aria-label="`WhatsApp de ${e.nome}`">WhatsApp</a>
                            <button v-if="e.estadoAcesso !== 'activo' && !codigos[e.id]" type="button" class="btn btn-sm btn-outline-primary"
                                    :disabled="accao.ocupado.value" data-enviar-codigo @click="gerarCodigo(e)">Dar acesso ao portal</button>
                          </span>
                          <span v-else class="d-flex flex-wrap gap-1 align-items-center">
                            <span class="text-body-secondary">sem telemóvel</span>
                            <button v-if="e.estadoAcesso !== 'activo' && !codigos[e.id]" type="button" class="btn btn-sm btn-outline-primary"
                                    :disabled="accao.ocupado.value" data-criar-utilizador @click="criarUtilizador(e, a.id)">Criar utilizador</button>
                          </span>
                          <div v-if="codigos[e.id]?.tipo === 'utilizador'" class="codigo-novo w-100" role="status" data-utilizador-encarregado>
                            Utilizador <strong class="font-monospace">{{ codigos[e.id].utilizador }}</strong>,
                            palavra-passe <strong class="font-monospace">{{ codigos[e.id].palavraPasse }}</strong>.
                            Entregue em papel: no primeiro acesso, escolhe uma palavra-passe só sua.
                          </div>
                          <div v-else-if="codigos[e.id]" class="codigo-novo w-100" role="status">
                            Conta activa: entra com o telemóvel e a palavra-passe <strong class="font-monospace">{{ codigos[e.id].codigo }}</strong>.
                            <a class="btn btn-sm btn-success ms-1" target="_blank" rel="noopener"
                               :href="ligacaoWhatsApp(codigos[e.id].encarregado.telefoneNormalizado, mensagemAcesso(codigos[e.id]))">Enviar por WhatsApp</a>
                          </div>
                        </div>
                      </li>
                    </ul>
                  </EstadoPedido>
                </div>
              </div>
              <div class="col-12 col-xl-4">
                <AcessosTurma :turma="turma.id" />
              </div>
            </div>
          </template>

          <!-- ======================================================== Conselho de notas -->
          <template v-else-if="separador === 'conselho'">
            <div v-if="!numerica" class="card card-body shadow-sm">Esta turma não tem conselho de notas com votos.</div>
            <EstadoPedido v-else :carregando="conselho.carregando.value && !conselho.dados.value" :erro="conselho.erro.value" @repetir="conselho.executar()">
              <div v-if="conselho.dados.value" class="card shadow-sm" data-conselho>
                <div class="card-header d-flex justify-content-between align-items-center gap-2">
                  <span>Conselho de notas</span>
                  <span class="badge" :class="ESTADOS_CONSELHO[conselho.dados.value.estado].classe">{{ ESTADOS_CONSELHO[conselho.dados.value.estado].texto }}</span>
                </div>
                <div class="card-body">
                  <template v-if="conselho.dados.value.terceiroTrimestrePublicado">
                    <p v-if="conselho.dados.value.conselho" class="mb-2">Realizado a {{ fData(conselho.dados.value.conselho.data) }}.</p>
                    <div class="indicadores mb-3">
                      <div class="indicador"><span class="valor text-success">{{ situacoes.transita }}</span>Transitam</div>
                      <div class="indicador"><span class="valor text-danger">{{ situacoes.nao_transita }}</span>Não transitam</div>
                      <div class="indicador"><span class="valor">{{ situacoes.pendente }}</span>Sem nota final</div>
                      <div class="indicador"><span class="valor">{{ conselho.dados.value.votos.length }}</span>Votos</div>
                    </div>
                  </template>
                  <p v-else class="mb-3">O conselho de notas realiza-se no fim do ano, depois de publicadas as notas do 3.º trimestre.</p>
                  <RouterLink class="btn btn-primary" :to="{ name: 'conselho', params: { id: turma.id } }">Abrir o conselho de notas</RouterLink>
                </div>
              </div>
            </EstadoPedido>
          </template>
        </div>
      </EstadoPedido>
    </template>
  </EstadoPedido>
</template>

<style scoped>
.voltar { text-decoration: none; font-weight: 600; }
.min-w-0 { min-width: 0; }
.pastilha {
  display: inline-block; padding: 0.1rem 0.55rem; border-radius: 999px; font-size: 0.75rem; font-weight: 700;
  background: var(--disc-fundo); color: var(--disc-texto);
}
.trimestres .btn { display: inline-flex; align-items: center; gap: 0.35rem; }
.estado-tri { width: 0.5rem; height: 0.5rem; border-radius: 50%; }
.estado-tri.e-aberto { background: var(--bs-success); }
.estado-tri.e-fechado { background: var(--bs-secondary); }
.estado-tri.e-publicado { background: #fff; box-shadow: 0 0 0 2px var(--bs-primary); }

/* Separadores: deslizam na horizontal no telemóvel */
.separadores { flex-wrap: nowrap; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
.separadores .nav-link { white-space: nowrap; display: inline-flex; align-items: center; gap: 0.4rem; }

.indicadores { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.5rem; }
.indicador {
  display: flex; flex-direction: column; padding: 0.6rem 0.8rem; border: 1px solid var(--ge-borda); border-radius: 0.75rem;
  background: var(--bs-body-bg); font-size: 0.8rem; color: var(--bs-secondary-color);
}
button.indicador:hover { border-color: var(--ge-azul); }
.indicador .valor { font-size: 1.4rem; font-weight: 800; line-height: 1.2; color: var(--bs-body-color); }
.indicador .valor.text-success { color: var(--bs-success) !important; }
.indicador .valor.text-danger { color: var(--bs-danger) !important; }
.indicador .valor.text-warning-emphasis { color: var(--bs-warning-text-emphasis) !important; }

.disciplina-linha { display: grid; grid-template-columns: auto minmax(0, 1fr) 6rem 5rem; align-items: center; gap: 0.75rem; }
.progresso { display: block; height: 0.45rem; border-radius: 999px; background: var(--bs-secondary-bg); overflow: hidden; }
.progresso > span { display: block; height: 100%; border-radius: 999px; }
.motivos { padding-left: 1.1rem; color: var(--bs-danger-text-emphasis); }

.aproveitamento th { font-weight: normal; }
.aproveitamento thead th { background: var(--ge-cabecalho-tabela); font-size: 0.8rem; font-weight: 700; }
.aproveitamento .actual { background: var(--bs-primary-bg-subtle); }
.barra { display: block; height: 0.35rem; margin: 0.3rem auto 0.15rem; max-width: 7rem; border-radius: 999px; background: var(--bs-secondary-bg); overflow: hidden; }
.barra > span { display: block; height: 100%; }

.encarregado { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-top: 0.4rem; padding-left: 1.2rem; }
.codigo-novo { padding: 0.4rem 0.6rem; border-radius: 0.5rem; background: var(--bs-success-bg-subtle); }

@media (max-width: 575.98px) {
  .indicadores { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .separadores .nav-item { flex: 1 1 auto; }
  .separadores .nav-link { width: 100%; justify-content: center; gap: 0.2rem; padding-inline: 0.3rem; font-size: 0.8rem; }
  .separadores .badge { font-size: 0.6rem; padding: 0.2em 0.45em; }
  .disciplina-linha { grid-template-columns: auto minmax(0, 1fr) 4.5rem; }
  .disciplina-linha .progresso { display: none; }
  .encarregado { padding-left: 0; }
}
</style>
