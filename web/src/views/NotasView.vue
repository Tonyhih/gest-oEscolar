<script setup>
import { computed, ref, watch } from 'vue';
import { api, descarregar } from '@/api/cliente.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { lerNota, nota1 } from '@/util/formatar.js';
import { macPonderada, mtDe, PESOS_AC } from '@/util/avaliacao.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

const props = defineProps({ id: { type: String, required: true }, disciplina: { type: String, required: true } });
const auth = useAutenticacao();
const accao = useAccao();

const turma = usePedido(() => api.get(`/turmas/${props.id}`));
const atribuicoes = usePedido(() => api.get(`/turmas/${props.id}/atribuicoes`), { inicial: [] });
const anos = usePedido(() => api.get('/anos-lectivos'), { inicial: [] });
const t = computed(() => turma.dados.value);
const atribuicao = computed(() => atribuicoes.dados.value.find((a) => a.disciplina === props.disciplina));
const escala = computed(() => t.value?.avaliacao.escalaMaxima ?? 20);
const minima = computed(() => t.value?.avaliacao.notaMinimaAprovacao ?? 10);
const pesos = computed(() => t.value?.avaliacao.pesosAc ?? PESOS_AC);
const AC = [0, 1, 2, 3, 4];

// Dois painéis no mesmo trimestre: as 5 avaliações contínuas (que dão o MAC) e as provas (NPP, NPT) com a MT
const painel = ref('ac');

const trimestre = ref(1);
const linhas = ref([]);
const grelha = usePedido(async () => {
  const r = await api.get(`/turmas/${props.id}/disciplinas/${props.disciplina}/notas`, { trimestre: trimestre.value });
  // Os campos são texto para aceitar a vírgula decimal ("12,5")
  linhas.value = r.map((l) => ({ ...l, ed: { ac: l.ac.map(txt), npp: txt(l.npp), npt: txt(l.npt), exame: txt(l.exame) } }));
  return r;
}, { inicial: [] });
watch(trimestre, () => grelha.executar());
const txt = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','));

const estadoTrimestre = computed(() => {
  const ano = anos.dados.value.find((a) => a.id === t.value?.anoLectivoId);
  return ano?.trimestres.find((x) => x.numero === trimestre.value);
});
const publicada = computed(() => linhas.value[0]?.publicada ?? false);
const ehProfessorDaDisciplina = computed(() => auth.perfil === 'professor' && atribuicao.value?.professor === auth.utilizador.professorId);
const podeEditar = computed(() => ehProfessorDaDisciplina.value && !publicada.value && estadoTrimestre.value?.aberto);
const motivoSoLeitura = computed(() => {
  if (!ehProfessorDaDisciplina.value) return 'Só o professor desta disciplina lança as notas.';
  if (publicada.value) return 'As notas deste trimestre já foram publicadas. As correcções são feitas pelo director.';
  if (!estadoTrimestre.value?.aberto) return 'Este trimestre está fechado para lançamento.';
  return '';
});

/** Erro de uma célula: não é número ou está fora da escala da classe. */
function erroCelula(valor) {
  const n = lerNota(valor);
  if (n === null) return '';
  if (Number.isNaN(n)) return 'Não é um número';
  if (n < 0 || n > escala.value) return `Entre 0 e ${escala.value}`;
  return '';
}
/** Nota antiga, lançada antes da avaliação contínua: tem MAC mas nenhuma AC. */
const macAntigo = (l) => l.mac !== null && l.ac.every((a) => a === null);
/**
 * MAC e MT previstos enquanto o professor escreve (os oficiais são calculados pelo servidor ao gravar).
 * Sem AC escritas, uma nota antiga mantém o MAC que tinha.
 */
function macPrevisto(l) {
  if (!podeEditar.value) return l.mac;
  const acs = l.ed.ac.map(lerNota);
  if (acs.every((a) => a === null)) return macAntigo(l) ? l.mac : null;
  return macPonderada(acs, pesos.value);
}
const mtPrevista = (l) => (podeEditar.value ? mtDe(macPrevisto(l), lerNota(l.ed.npp), lerNota(l.ed.npt)) : l.mt);
const negativa = (v) => v !== null && v !== undefined && v < minima.value;

const errosAc = computed(() => linhas.value.some((l) => l.ed.ac.some(erroCelula)));
const errosProvas = computed(() => linhas.value.some((l) => ['npp', 'npt'].some((c) => erroCelula(l.ed[c]))));
const temErros = computed(() => errosAc.value || errosProvas.value);

async function gravar() {
  // Grava os dois painéis de uma vez: as AC, a NPP e a NPT de cada aluno com alguma nota
  const corpo = linhas.value
    .filter((l) => l.ed.ac.some((a) => a !== '') || l.ed.npp !== '' || l.ed.npt !== '' || l.id)
    .map((l) => ({ matricula: l.matricula, ac: l.ed.ac.map(lerNota), npp: lerNota(l.ed.npp), npt: lerNota(l.ed.npt) }));
  if (!corpo.length) return;
  const r = await accao.correr(() => api.put(`/turmas/${props.id}/disciplinas/${props.disciplina}/notas`, corpo, { trimestre: trimestre.value }),
    'Notas gravadas.');
  if (r) grelha.executar();
}

// ---------------------------------------------------------------- Exame (classes de exame)
const podeExame = computed(() => t.value?.avaliacao.classeDeExame && (ehProfessorDaDisciplina.value || auth.perfil === 'secretaria'));
const resultadosExame = ref({});
async function gravarExames() {
  const corpo = linhas.value.filter((l) => l.ed.exame !== '').map((l) => ({ matricula: l.matricula, exame: lerNota(l.ed.exame) }));
  const r = await accao.correr(() => api.put(`/turmas/${props.id}/disciplinas/${props.disciplina}/exame`, corpo), 'Notas de exame gravadas.');
  if (r) resultadosExame.value = Object.fromEntries(r.map((x) => [x.matricula, x]));
}

const miniPauta = () => accao.correr(() => descarregar(`/turmas/${props.id}/disciplinas/${props.disciplina}/mini-pauta`,
  `mini-pauta-${atribuicao.value?.sigla ?? 'disciplina'}-${trimestre.value}-trimestre.pdf`, { trimestre: trimestre.value }));

// ---------------------------------------------------------------- Correcção (director)
const correcao = ref(null);
function abrirCorrecao(l) {
  correcao.value = { linha: l, campo: painel.value === 'ac' ? 'ac1' : 'npt', valor: '', justificacao: '' };
}
async function corrigir() {
  const c = correcao.value;
  const r = await accao.correr(() => api.post(`/notas/${c.linha.id}/correccoes`,
    { campo: c.campo, valor: lerNota(c.valor), justificacao: c.justificacao }), 'Nota corrigida e registada na auditoria.');
  if (r) { correcao.value = null; grelha.executar(); }
}
</script>

<template>
  <RouterLink :to="{ name: 'turma', params: { id } }" class="small">&larr; Turma</RouterLink>
  <EstadoPedido :carregando="turma.carregando.value" :erro="turma.erro.value" @repetir="turma.executar()">
    <template v-if="t">
      <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 my-2">
        <div>
          <h1 class="h4 mb-0">Notas de {{ atribuicao?.sigla ?? 'disciplina' }}</h1>
          <span class="text-body-secondary small">{{ t.designacao }} · escala 0–{{ escala }} · aprovação ≥ {{ minima }}</span>
        </div>
        <div class="d-flex flex-wrap gap-2 align-items-center">
        <button type="button" class="btn btn-outline-secondary" :disabled="accao.ocupado.value" @click="miniPauta">Mini-pauta (PDF)</button>
        <div class="btn-group" role="group" aria-label="Trimestre">
          <template v-for="n in [1, 2, 3]" :key="n">
            <input :id="`tri-${n}`" v-model="trimestre" type="radio" class="btn-check" name="trimestre" :value="n" />
            <label class="btn btn-outline-primary" :for="`tri-${n}`">{{ n }}.º<span class="d-none d-sm-inline"> trimestre</span><span class="d-sm-none"> T</span></label>
          </template>
        </div>
        </div>
      </div>

      <div v-if="motivoSoLeitura" class="alert alert-secondary py-2 small" role="status">{{ motivoSoLeitura }}</div>
      <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

      <EstadoPedido :carregando="grelha.carregando.value" :erro="grelha.erro.value" :vazio="linhas.length === 0"
                    texto-vazio="A turma não tem alunos." @repetir="grelha.executar()">
        <form class="card shadow-sm" @submit.prevent="gravar">
          <div class="card-header pb-0 border-bottom-0">
            <ul class="nav nav-tabs card-header-tabs" role="tablist">
              <li class="nav-item" role="presentation">
                <button id="tab-ac" type="button" role="tab" class="nav-link" :class="{ active: painel === 'ac' }"
                        :aria-selected="painel === 'ac'" aria-controls="painel-ac" @click="painel = 'ac'">
                  Avaliação contínua <span v-if="errosAc" class="badge text-bg-danger ms-1">!</span></button>
              </li>
              <li class="nav-item" role="presentation">
                <button id="tab-provas" type="button" role="tab" class="nav-link" :class="{ active: painel === 'provas' }"
                        :aria-selected="painel === 'provas'" aria-controls="painel-provas" @click="painel = 'provas'">
                  Provas e MT <span v-if="errosProvas" class="badge text-bg-danger ms-1">!</span></button>
              </li>
            </ul>
          </div>

          <!-- Painel 1: as 5 avaliações contínuas e o MAC (média ponderada) -->
          <div v-show="painel === 'ac'" id="painel-ac" class="table-responsive" role="tabpanel" aria-labelledby="tab-ac">
            <table class="table table-sm table-hover mb-0 grelha-notas">
              <caption class="visually-hidden">Avaliações contínuas do {{ trimestre }}.º trimestre</caption>
              <thead>
                <tr><th scope="col">Aluno</th>
                  <th v-for="k in AC" :key="k" scope="col" :title="`Avaliação contínua ${k + 1}, peso ${pesos[k]}%`">
                    AC{{ k + 1 }} <span class="fw-normal text-body-secondary small">{{ pesos[k] }}%</span></th>
                  <th scope="col" title="Média ponderada das avaliações contínuas">MAC</th>
                  <th v-if="auth.perfil === 'director' && publicada" scope="col"></th></tr>
              </thead>
              <tbody>
                <tr v-for="l in linhas" :key="l.matricula">
                  <td class="nome">{{ l.aluno.nome }}</td>
                  <td v-for="k in AC" :key="k">
                    <input v-if="podeEditar" v-model="l.ed.ac[k]" class="form-control form-control-sm" :class="{ 'is-invalid': erroCelula(l.ed.ac[k]) }"
                           inputmode="decimal" :aria-label="`AC${k + 1} de ${l.aluno.nome}`" :title="erroCelula(l.ed.ac[k])" />
                    <span v-else>{{ nota1(l.ac[k]) }}</span>
                  </td>
                  <td>
                    <strong :class="{ negativa: negativa(macPrevisto(l)) }">{{ nota1(macPrevisto(l)) }}</strong>
                    <span v-if="macAntigo(l) && macPrevisto(l) === l.mac" class="text-body-secondary small ms-1"
                          title="MAC lançado antes das avaliações contínuas. Ao lançar AC neste trimestre, passa a ser calculado.">(antigo)</span>
                  </td>
                  <td v-if="auth.perfil === 'director' && publicada">
                    <button v-if="l.id" type="button" class="btn btn-sm btn-outline-secondary" @click="abrirCorrecao(l)">Corrigir</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Painel 2: MAC (vem do painel 1), prova do professor, prova trimestral e MT -->
          <div v-show="painel === 'provas'" id="painel-provas" class="table-responsive" role="tabpanel" aria-labelledby="tab-provas">
            <table class="table table-sm table-hover mb-0 grelha-notas">
              <caption class="visually-hidden">Provas e média do {{ trimestre }}.º trimestre</caption>
              <thead>
                <tr><th scope="col">Aluno</th><th scope="col" title="Média ponderada das avaliações contínuas">MAC</th>
                  <th scope="col" title="Nota da prova do professor">NPP</th><th scope="col" title="Nota da prova trimestral">NPT</th>
                  <th scope="col" title="Média trimestral">MT</th><th v-if="auth.perfil === 'director' && publicada" scope="col"></th></tr>
              </thead>
              <tbody>
                <tr v-for="l in linhas" :key="l.matricula">
                  <td class="nome">{{ l.aluno.nome }}</td>
                  <td><span :class="{ negativa: negativa(macPrevisto(l)) }">{{ nota1(macPrevisto(l)) }}</span></td>
                  <td v-for="c in ['npp', 'npt']" :key="c">
                    <input v-if="podeEditar" v-model="l.ed[c]" class="form-control form-control-sm" :class="{ 'is-invalid': erroCelula(l.ed[c]) }"
                           inputmode="decimal" :aria-label="`${c.toUpperCase()} de ${l.aluno.nome}`" :title="erroCelula(l.ed[c])" />
                    <span v-else :class="{ negativa: negativa(l[c]) }">{{ nota1(l[c]) }}</span>
                  </td>
                  <td><strong :class="{ negativa: negativa(mtPrevista(l)) }">{{ nota1(mtPrevista(l)) }}</strong></td>
                  <td v-if="auth.perfil === 'director' && publicada">
                    <button v-if="l.id" type="button" class="btn btn-sm btn-outline-secondary" @click="abrirCorrecao(l)">Corrigir</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="card-footer d-flex flex-wrap gap-2 align-items-center">
            <button v-if="podeEditar" type="submit" class="btn btn-primary" :disabled="accao.ocupado.value || temErros">Gravar notas</button>
            <span class="small text-body-secondary">
              MAC = média ponderada das AC lançadas (pesos da classe; se faltar alguma, os pesos das lançadas são reajustados).
              MT = (MAC + NPP + NPT) / 3.<template v-if="podeEditar"> «Gravar» guarda os dois painéis. Pode usar vírgula decimal (12,5).</template>
            </span>
          </div>
        </form>

        <form v-if="correcao" class="card card-body shadow-sm mt-3" @submit.prevent="corrigir">
          <h2 class="h6">Corrigir nota de {{ correcao.linha.aluno.nome }} ({{ trimestre }}.º trimestre)</h2>
          <div class="row g-2">
            <div class="col-4 col-md-2"><label class="form-label small" for="co-campo">Campo</label>
              <select id="co-campo" v-model="correcao.campo" class="form-select form-select-sm">
                <option v-for="k in AC" :key="k" :value="`ac${k + 1}`">AC{{ k + 1 }}</option>
                <option v-if="macAntigo(correcao.linha)" value="mac">MAC</option>
                <option value="npp">NPP</option><option value="npt">NPT</option>
                <option v-if="t.avaliacao.classeDeExame" value="exame">Exame</option>
              </select></div>
            <div class="col-4 col-md-2"><label class="form-label small" for="co-valor">Novo valor</label>
              <input id="co-valor" v-model="correcao.valor" inputmode="decimal" class="form-control form-control-sm" required /></div>
            <div class="col-12 col-md-8"><label class="form-label small" for="co-just">Justificação (mín. 10 caracteres)</label>
              <input id="co-just" v-model="correcao.justificacao" class="form-control form-control-sm" minlength="10" required /></div>
          </div>
          <div class="mt-2 d-flex gap-2">
            <button type="submit" class="btn btn-sm btn-primary" :disabled="accao.ocupado.value || !!erroCelula(correcao.valor)">Corrigir</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" @click="correcao = null">Cancelar</button>
          </div>
        </form>

        <form v-if="podeExame" class="card shadow-sm mt-3" @submit.prevent="gravarExames">
          <div class="card-header">Prova de exame <span class="small text-body-secondary">· CF = MFD × 40% + exame × 60%</span></div>
          <div class="table-responsive">
            <table class="table table-sm mb-0 grelha-notas">
              <thead><tr><th>Aluno</th><th>Exame</th><th>MFD</th><th>CF</th><th>Final</th></tr></thead>
              <tbody>
                <tr v-for="l in linhas" :key="l.matricula">
                  <td class="nome">{{ l.aluno.nome }}</td>
                  <td><input v-model="l.ed.exame" class="form-control form-control-sm" :class="{ 'is-invalid': erroCelula(l.ed.exame) }"
                             inputmode="decimal" :aria-label="`Exame de ${l.aluno.nome}`" /></td>
                  <td>{{ nota1(resultadosExame[l.matricula]?.mfd) }}</td>
                  <td>{{ nota1(resultadosExame[l.matricula]?.cf) }}</td>
                  <td><strong :class="{ negativa: resultadosExame[l.matricula]?.aprovado === false }">{{ resultadosExame[l.matricula]?.notaFinal ?? '—' }}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="card-footer"><button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">Gravar exames</button></div>
        </form>
      </EstadoPedido>
    </template>
  </EstadoPedido>
</template>
