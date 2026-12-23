<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { conselho as recursoConselho } from '@/api/recursos/conselho.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { notas } from '@/api/recursos/notas.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { data as dataCurta, hoje, nota1, notaInteira, SITUACOES } from '@/util/formatar.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { vRotulos } from '@/directivas/rotulos.js';

// Conselho de notas (fim do ano): o director de turma e os professores revêem a pauta geral e as
// mini-pautas, o DT regista os votos e fecha a acta; o relatório resume o aproveitamento da turma.
const props = defineProps({ id: { type: String, required: true } });
const auth = useAutenticacao();
const accao = useAccao();

const cn = usePedido(() => recursoConselho.obter(props.id));
const c = computed(() => cn.dados.value);
const estado = computed(() => c.value?.estado);
const podeVotar = computed(() => c.value?.podeGerir && estado.value === 'aberto');
const ESTADOS = {
  por_abrir: { texto: 'Por realizar', classe: 'text-bg-secondary' },
  aberto: { texto: 'Acta aberta', classe: 'text-bg-warning' },
  fechado: { texto: 'Acta fechada', classe: 'text-bg-success' },
};
const separador = ref('pauta');
const minima = computed(() => c.value?.turma.notaMinimaAprovacao ?? 10);
const negativa = (v) => v !== null && v !== undefined && v < minima.value;

const resumo = computed(() => {
  const r = { transita: 0, nao_transita: 0, pendente: 0, porVoto: 0 };
  for (const l of c.value?.linhas ?? []) {
    r[l.situacao] += 1;
    if (l.situacao === 'transita' && l.situacaoSemVotos !== 'transita') r.porVoto += 1;
  }
  return r;
});
const valoresVotados = computed(() => (c.value?.votos ?? []).reduce((s, v) => s + v.valores, 0));

// ---------------------------------------------------------------- Abrir o conselho
const abertura = reactive({ data: hoje(), presentes: [] });
async function abrir() {
  const r = await accao.correr(() => recursoConselho.abrir(props.id, abertura), 'Conselho de notas aberto.');
  if (r) cn.dados.value = r;
}

// ---------------------------------------------------------------- Votos
const voto = ref(null);
function abrirVoto(l, d) {
  if (!podeVotar.value) return;
  const n = l.notas[d.sigla];
  if (n.calculada === null) return;
  const anterior = c.value.votos.find((v) => v.matricula === l.matricula && v.disciplina === d.id);
  voto.value = { linha: l, disciplina: d, calculada: n.calculada, valores: n.votos || 1, justificacao: anterior?.justificacao ?? '',
                 tinha: n.votos > 0 };
}
const maxValores = computed(() => (voto.value ? c.value.turma.escalaMaxima - voto.value.calculada : 0));
async function gravarVoto(valores) {
  const v = voto.value;
  const corpo = [{ matricula: v.linha.matricula, disciplina: v.disciplina.id, valores,
                   ...(valores && v.justificacao.trim() ? { justificacao: v.justificacao.trim() } : {}) }];
  const r = await accao.correr(() => recursoConselho.gravarVotos(props.id, corpo),
    valores ? `Voto registado: ${v.disciplina.sigla} de ${v.linha.aluno.nome} passa a ${Math.min(v.calculada + valores, c.value.turma.escalaMaxima)}.`
      : 'Voto retirado.');
  if (r) { cn.dados.value = r; voto.value = null; relatorio.executar(); }
}

// ---------------------------------------------------------------- Mini-pautas
const atribuicoes = usePedido(() => recursoTurmas.atribuicoes(props.id), { inicial: [] });
/** O DT e a direcção vêem todas as disciplinas; os outros professores só as suas. */
const disciplinasVisiveis = computed(() => {
  const todas = c.value?.disciplinas ?? [];
  if (auth.perfil !== 'professor' || auth.dirige(props.id)) return todas;
  const minhas = new Set(atribuicoes.dados.value.filter((a) => a.professor === auth.utilizador.professorId).map((a) => a.disciplina));
  return todas.filter((d) => minhas.has(d.id));
});
const disciplina = ref(null);
watch(disciplinasVisiveis, (ds) => { if (!disciplina.value && ds.length) disciplina.value = ds[0].id; }, { immediate: true });
const resultados = usePedido(() => recursoTurmas.resultados(props.id, disciplina.value), { imediato: false });
watch([disciplina, separador], () => { if (separador.value === 'mini' && disciplina.value) resultados.executar(); });
const r = computed(() => resultados.dados.value);
const siglaDe = (id) => c.value?.disciplinas.find((d) => d.id === id)?.sigla ?? 'disciplina';
const miniPautaPdf = (t) => accao.correr(() => notas.miniPautaPdf(props.id, disciplina.value,
  `mini-pauta-${siglaDe(disciplina.value)}-${t}-trimestre.pdf`, t));

// ---------------------------------------------------------------- Acta e relatório
const acta = reactive({ data: '', presentes: [], observacoes: '' });
watch(() => c.value?.conselho, (k) => {
  if (k) Object.assign(acta, { data: k.data, presentes: [...k.presentes], observacoes: k.observacoes ?? '' });
}, { immediate: true });
async function gravarActa() {
  const x = await accao.correr(() => recursoConselho.actualizar(props.id,
    { data: acta.data, presentes: acta.presentes, observacoes: acta.observacoes.trim() || null }), 'Acta gravada.');
  if (x) { cn.dados.value = x; relatorio.executar(); }
}
async function fechar() {
  if (!confirm('Fechar a acta do conselho de notas? Os votos ficam definitivos; só o director a pode reabrir.')) return;
  const x = await accao.correr(() => recursoConselho.fechar(props.id), 'Acta fechada. A pauta final está definitiva.');
  if (x) { cn.dados.value = x; voto.value = null; relatorio.executar(); }
}
const motivoReabrir = ref('');
async function reabrir() {
  const x = await accao.correr(() => recursoConselho.reabrir(props.id, { motivo: motivoReabrir.value }), 'Acta reaberta.');
  if (x) { cn.dados.value = x; motivoReabrir.value = ''; relatorio.executar(); }
}
const relatorio = usePedido(() => recursoConselho.relatorio(props.id), { imediato: false });
watch(separador, (s) => { if (s === 'acta' && !relatorio.dados.value) relatorio.executar(); });
const rel = computed(() => relatorio.dados.value);
const relatorioPdf = () => accao.correr(() => recursoConselho.relatorioPdf(props.id,
  `relatorio-conselho-${c.value.turma.designacao.replace(/\W+/g, '-')}.pdf`, { formato: 'pdf' }));
const pct = (v) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')}%`);
const LINHAS_MOVIMENTO = [
  ['Matriculados', 'movimento', 'matriculados'], ['Desistentes', 'movimento', 'desistentes'],
  ['Transferidos', 'movimento', 'transferidos'], ['Avaliados', 'movimento', 'avaliados'],
  ['Aprovados (transitam)', 'aproveitamento', 'aprovados'], ['Reprovados (não transitam)', 'aproveitamento', 'reprovados'],
  ['Sem nota final', 'aproveitamento', 'pendentes'],
];
</script>

<template>
  <RouterLink :to="{ name: 'turma', params: { id } }" class="small">&larr; Turma</RouterLink>
  <EstadoPedido :carregando="cn.carregando.value && !c" :erro="cn.erro.value" @repetir="cn.executar()">
    <template v-if="c">
      <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 my-2">
        <div>
          <h1 class="h4 mb-0">Conselho de notas · {{ c.turma.designacao }}</h1>
          <span class="text-body-secondary small">Director(a) de turma: {{ c.turma.directorTurma ?? '—' }}
            <template v-if="c.conselho"> · {{ dataCurta(c.conselho.data) }}</template></span>
        </div>
        <span class="badge fs-6" :class="ESTADOS[estado].classe">{{ ESTADOS[estado].texto }}</span>
      </div>
      <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

      <!-- Ainda não aberto -->
      <div v-if="estado === 'por_abrir'" class="card card-body shadow-sm mb-3">
        <p v-if="!c.terceiroTrimestrePublicado" class="mb-0">O conselho de notas realiza-se no fim do ano, depois de publicadas as notas do 3.º trimestre.
          Pode já consultar a pauta geral e as mini-pautas.</p>
        <p v-else-if="!c.podeGerir" class="mb-0">O conselho de notas ainda não foi aberto pelo director de turma.</p>
        <form v-else @submit.prevent="abrir">
          <h2 class="h6">Abrir o conselho de notas</h2>
          <div class="row g-2">
            <div class="col-6 col-md-3"><label class="form-label" for="cn-data">Data</label>
              <input id="cn-data" v-model="abertura.data" type="date" class="form-control" required /></div>
            <fieldset class="col-12 col-md-9">
              <legend class="form-label fs-6 mb-1">Professores presentes</legend>
              <div class="d-flex flex-wrap gap-3">
                <div v-for="p in c.professores" :key="p.id" class="form-check">
                  <input :id="`ab-${p.id}`" v-model="abertura.presentes" :value="p.id" type="checkbox" class="form-check-input" />
                  <label class="form-check-label" :for="`ab-${p.id}`">{{ p.nome }}
                    <span class="small text-body-secondary">{{ p.directorTurma ? 'DT' : '' }} {{ p.disciplinas.join(', ') }}</span></label>
                </div>
              </div>
            </fieldset>
          </div>
          <button type="submit" class="btn btn-primary mt-2" :disabled="accao.ocupado.value">Abrir conselho</button>
        </form>
      </div>

      <ul class="nav nav-tabs mb-3" role="tablist">
        <li v-for="[s, texto] in [['pauta', 'Pauta geral'], ['mini', 'Mini-pautas'], ['acta', 'Acta e relatório']]" :key="s" class="nav-item" role="presentation">
          <button :id="`tab-${s}`" type="button" role="tab" class="nav-link" :class="{ active: separador === s }" :aria-selected="separador === s"
                  @click="separador = s">{{ texto }}</button>
        </li>
      </ul>

      <!-- ============================================================ Pauta geral com votos -->
      <section v-show="separador === 'pauta'" role="tabpanel" aria-labelledby="tab-pauta">
        <div class="d-flex flex-wrap gap-2 align-items-center mb-2">
          <span class="badge text-bg-success">{{ resumo.transita }} transitam</span>
          <span class="badge text-bg-danger">{{ resumo.nao_transita }} não transitam</span>
          <span v-if="resumo.pendente" class="badge text-bg-secondary">{{ resumo.pendente }} sem nota final</span>
          <span class="badge text-bg-info">{{ c.votos.length }} votos · {{ valoresVotados }} valores · {{ resumo.porVoto }} transitam por voto</span>
        </div>
        <p v-if="podeVotar" class="small text-body-secondary mb-2">Clique numa nota para votar. O voto soma valores à nota final calculada.</p>

        <form v-if="voto" class="card card-body shadow-sm mb-3 border-primary" @submit.prevent="gravarVoto(voto.valores)">
          <h2 class="h6 mb-2">Votar: {{ voto.linha.aluno.nome }} · {{ voto.disciplina.nome }} (nota calculada {{ voto.calculada }})</h2>
          <div class="row g-2 align-items-end">
            <div class="col-4 col-md-2"><label class="form-label" for="v-val">Valores</label>
              <input id="v-val" v-model.number="voto.valores" type="number" min="1" :max="maxValores" step="1" class="form-control" required /></div>
            <div class="col-8 col-md-2"><span class="form-label d-block">Nota final</span>
              <strong class="fs-5" :class="{ negativa: negativa(voto.calculada + (voto.valores || 0)) }">{{ voto.calculada + (voto.valores || 0) }}</strong></div>
            <div class="col-12 col-md-5"><label class="form-label" for="v-just">Justificação (opcional)</label>
              <input id="v-just" v-model="voto.justificacao" maxlength="500" class="form-control" /></div>
            <div class="col-12 col-md-3 d-flex flex-wrap gap-2">
              <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value || !(voto.valores >= 1 && voto.valores <= maxValores)">Gravar voto</button>
              <button v-if="voto.tinha" type="button" class="btn btn-outline-danger" :disabled="accao.ocupado.value" @click="gravarVoto(0)">Retirar</button>
              <button type="button" class="btn btn-outline-secondary" @click="voto = null">Cancelar</button>
            </div>
          </div>
          <p v-if="maxValores < 1" class="small text-danger mb-0 mt-1">A nota já está no máximo da escala.</p>
        </form>

        <div class="table-responsive card shadow-sm">
          <table class="table table-sm table-bordered table-hover mb-0 tabela-pauta text-center align-middle">
            <caption class="visually-hidden">Pauta geral com os votos do conselho de notas</caption>
            <thead>
              <tr><th scope="col">N.º</th><th scope="col" class="text-start">Nome</th>
                <th v-for="d in c.disciplinas" :key="d.id" scope="col" :title="d.nome">{{ d.sigla }}<span v-if="d.chave" title="Disciplina-chave">*</span></th>
                <th scope="col">Neg.</th><th scope="col">Situação</th></tr>
            </thead>
            <tbody>
              <tr v-for="(l, i) in c.linhas" :key="l.matricula">
                <td>{{ i + 1 }}</td>
                <td class="text-start">{{ l.aluno.nome }}</td>
                <td v-for="d in c.disciplinas" :key="d.id" :class="{ 'table-info': l.notas[d.sigla].votos }">
                  <button v-if="podeVotar && l.notas[d.sigla].calculada !== null" type="button"
                          class="btn btn-link btn-sm p-0 text-decoration-none" :class="{ negativa: negativa(l.notas[d.sigla].final) }"
                          :aria-label="`Votar ${d.sigla} de ${l.aluno.nome}, nota ${l.notas[d.sigla].final}`" @click="abrirVoto(l, d)">
                    {{ notaInteira(l.notas[d.sigla].final) }}</button>
                  <span v-else :class="{ negativa: negativa(l.notas[d.sigla].final) }">{{ notaInteira(l.notas[d.sigla].final) }}</span>
                  <sup v-if="l.notas[d.sigla].votos" class="text-primary fw-semibold"
                       :title="`Nota calculada ${l.notas[d.sigla].calculada}, mais ${l.notas[d.sigla].votos} votado(s)`">+{{ l.notas[d.sigla].votos }}</sup>
                </td>
                <td>{{ l.negativas }}</td>
                <td :title="l.motivos?.join(' ')">
                  <span class="badge" :class="SITUACOES[l.situacao]?.classe">{{ SITUACOES[l.situacao]?.texto }}</span>
                  <span v-if="l.situacao === 'transita' && l.situacaoSemVotos !== 'transita'" class="d-block small text-primary">por voto</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="small text-body-secondary mt-2">* Disciplina-chave. <sup class="text-primary">+n</sup> valores votados no conselho.
          <template v-if="c.turma.classeDeExame">Classe de exame: transita só com todas as disciplinas positivas.</template></p>
      </section>

      <!-- ============================================================ Mini-pautas por disciplina -->
      <section v-show="separador === 'mini'" role="tabpanel" aria-labelledby="tab-mini">
        <div class="d-flex flex-wrap gap-2 align-items-end mb-2">
          <div><label class="form-label small" for="mp-d">Disciplina</label>
            <select id="mp-d" v-model="disciplina" class="form-select">
              <option v-for="d in disciplinasVisiveis" :key="d.id" :value="d.id">{{ d.nome }} ({{ d.sigla }})</option>
            </select></div>
          <div class="btn-group" role="group" aria-label="Mini-pautas trimestrais em PDF">
            <button v-for="t in [1, 2, 3]" :key="t" type="button" class="btn btn-outline-secondary" :disabled="!disciplina || accao.ocupado.value"
                    @click="miniPautaPdf(t)">{{ t }}.º T (PDF)</button>
          </div>
        </div>
        <EstadoPedido :carregando="resultados.carregando.value" :erro="resultados.erro.value" @repetir="resultados.executar()">
          <div v-if="r" class="table-responsive card shadow-sm">
            <table class="table table-sm table-bordered mb-0 text-center align-middle">
              <caption class="visually-hidden">Resultados anuais de {{ r.disciplina.nome }}</caption>
              <thead>
                <tr><th scope="col" class="text-start">Aluno</th><th scope="col">MT1</th><th scope="col">MT2</th><th scope="col">MT3</th>
                  <th scope="col">MFD</th><template v-if="r.classeDeExame"><th scope="col">Exame</th><th scope="col">CF</th></template>
                  <th scope="col">Nota</th><th scope="col">Votos</th><th scope="col">Final</th></tr>
              </thead>
              <tbody>
                <tr v-for="l in r.linhas" :key="l.matricula">
                  <td class="text-start">{{ l.aluno.nome }}</td>
                  <td v-for="(mt, k) in l.mts" :key="k" :class="{ negativa: negativa(mt) }">{{ nota1(mt) }}</td>
                  <td>{{ nota1(l.mfd) }}</td>
                  <template v-if="r.classeDeExame"><td>{{ nota1(l.exame) }}</td><td>{{ nota1(l.cf) }}</td></template>
                  <td>{{ notaInteira(l.notaCalculada) }}</td>
                  <td>{{ l.votos ? `+${l.votos}` : '' }}</td>
                  <td><strong :class="{ negativa: negativa(l.notaFinal) }">{{ notaInteira(l.notaFinal) }}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
        </EstadoPedido>
        <p class="small text-body-secondary mt-2">MFD = média das 3 MT; a nota é arredondada à unidade só no fim. Os PDF são as mini-pautas de cada trimestre (AV, MAC, NPP, NPT, MT).</p>
      </section>

      <!-- ============================================================ Acta e relatório -->
      <section v-show="separador === 'acta'" role="tabpanel" aria-labelledby="tab-acta">
        <form v-if="c.conselho && podeVotar" class="card card-body shadow-sm mb-3" @submit.prevent="gravarActa">
          <h2 class="h6">Acta</h2>
          <div class="row g-2">
            <div class="col-6 col-md-3"><label class="form-label" for="ac-data">Data</label>
              <input id="ac-data" v-model="acta.data" type="date" class="form-control" required /></div>
            <fieldset class="col-12 col-md-9">
              <legend class="form-label fs-6 mb-1">Professores presentes</legend>
              <div class="d-flex flex-wrap gap-3">
                <div v-for="p in c.professores" :key="p.id" class="form-check">
                  <input :id="`ac-${p.id}`" v-model="acta.presentes" :value="p.id" type="checkbox" class="form-check-input" />
                  <label class="form-check-label" :for="`ac-${p.id}`">{{ p.nome }}</label>
                </div>
              </div>
            </fieldset>
            <div class="col-12"><label class="form-label" for="ac-obs">Observações</label>
              <textarea id="ac-obs" v-model="acta.observacoes" rows="3" maxlength="4000" class="form-control"></textarea></div>
          </div>
          <div class="mt-2 d-flex flex-wrap gap-2">
            <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">Gravar acta</button>
            <button type="button" class="btn btn-primary" :disabled="accao.ocupado.value" @click="fechar">Fechar acta</button>
          </div>
        </form>
        <form v-if="estado === 'fechado' && c.podeReabrir" class="card card-body shadow-sm mb-3" @submit.prevent="reabrir">
          <label class="form-label" for="re-mot">Reabrir a acta (fica registado na auditoria)</label>
          <div class="d-flex flex-wrap gap-2">
            <input id="re-mot" v-model="motivoReabrir" class="form-control flex-grow-1 w-auto" minlength="3" maxlength="500" required
                   placeholder="Motivo" />
            <button type="submit" class="btn btn-outline-danger" :disabled="accao.ocupado.value">Reabrir</button>
          </div>
        </form>

        <EstadoPedido :carregando="relatorio.carregando.value" :erro="relatorio.erro.value" @repetir="relatorio.executar()">
          <div v-if="rel" class="card shadow-sm">
            <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
              <span>Relatório do conselho de notas<span v-if="estado !== 'fechado'" class="badge text-bg-warning ms-2">Provisório</span></span>
              <button type="button" class="btn btn-sm btn-primary" :disabled="accao.ocupado.value" @click="relatorioPdf">Relatório (PDF)</button>
            </div>
            <div class="card-body">
              <div class="row g-3">
                <div class="col-12 col-lg-6">
                  <h3 class="h6">Movimento e aproveitamento</h3>
                  <table class="table table-sm mb-1">
                    <thead><tr><th></th><th class="text-center">MF</th><th class="text-center">M</th><th class="text-center">F</th></tr></thead>
                    <tbody>
                      <tr v-for="[rotulo, grupo, chave] in LINHAS_MOVIMENTO" :key="chave">
                        <td>{{ rotulo }}</td>
                        <td class="text-center fw-semibold">{{ rel[grupo][chave].total }}</td>
                        <td class="text-center">{{ rel[grupo][chave].M }}</td><td class="text-center">{{ rel[grupo][chave].F }}</td>
                      </tr>
                    </tbody>
                  </table>
                  <p class="small mb-0">Aprovados sobre os avaliados: <strong>{{ pct(rel.aproveitamento.percentagemAprovados) }}</strong></p>
                </div>
                <div class="col-12 col-lg-6">
                  <h3 class="h6">Votos</h3>
                  <dl class="row small mb-2">
                    <dt class="col-8 fw-normal">Alunos votados</dt><dd class="col-4 fw-semibold mb-1">{{ rel.votos.alunosVotados }}</dd>
                    <dt class="col-8 fw-normal">Notas votadas (aluno e disciplina)</dt><dd class="col-4 fw-semibold mb-1">{{ rel.votos.disciplinasVotadas }}</dd>
                    <dt class="col-8 fw-normal">Valores votados</dt><dd class="col-4 fw-semibold mb-1">{{ rel.votos.valoresVotados }}</dd>
                    <dt class="col-8 fw-normal">Transitam graças aos votos</dt><dd class="col-4 fw-semibold mb-1">{{ rel.votos.aprovadosPorVoto.length }}</dd>
                  </dl>
                  <ul v-if="rel.votos.lista.length" class="small mb-0 ps-3">
                    <li v-for="v in rel.votos.lista" :key="v.aluno + v.sigla">{{ v.aluno }}: {{ v.sigla }} {{ v.notaCalculada }} +{{ v.valores }} → {{ v.notaFinal }}
                      <span v-if="v.justificacao" class="text-body-secondary">({{ v.justificacao }})</span></li>
                  </ul>
                </div>
                <div class="col-12">
                  <h3 class="h6">Por disciplina</h3>
                  <div v-rotulos class="table-responsive tabela-cartoes">
                    <table class="table table-sm mb-0 text-center">
                      <thead><tr><th class="text-start">Disciplina</th><th>Avaliados</th><th>Positivas</th><th>Negativas</th><th>% positivas</th><th>Votos</th><th>Valores</th></tr></thead>
                      <tbody>
                        <tr v-for="d in rel.porDisciplina" :key="d.sigla">
                          <td class="text-start">{{ d.nome }}<span v-if="d.chave">*</span></td><td>{{ d.avaliados }}</td><td>{{ d.positivas }}</td>
                          <td>{{ d.negativas }}</td><td>{{ pct(d.percentagemPositivas) }}</td><td>{{ d.alunosVotados }}</td><td>{{ d.valoresVotados }}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                <div class="col-12 small">
                  <p class="mb-1"><strong>Não transitam:</strong> {{ rel.reprovados.map((x) => `${x.aluno} (${x.motivos.join(' ')})`).join('; ') || 'nenhum.' }}</p>
                  <p class="mb-1"><strong>Desistentes:</strong> {{ rel.desistentes.map((x) => (x.motivo ? `${x.aluno} (${x.motivo})` : x.aluno)).join('; ') || 'nenhum.' }}</p>
                  <p class="mb-1"><strong>Transferidos:</strong> {{ rel.transferidos.join('; ') || 'nenhum.' }}</p>
                  <p class="mb-1"><strong>Presentes:</strong> {{ rel.presentes.join('; ') || '—' }}</p>
                  <p class="mb-0"><strong>Observações:</strong> {{ rel.conselho?.observacoes || '—' }}</p>
                </div>
              </div>
            </div>
          </div>
        </EstadoPedido>
      </section>
    </template>
  </EstadoPedido>
</template>
