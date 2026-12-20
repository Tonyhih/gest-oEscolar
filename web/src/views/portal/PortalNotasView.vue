<script setup>
import { computed, ref, watch } from 'vue';
import { descarregar } from '@/api/cliente.js';
import { useDadosPortal } from '@/composables/useDadosPortal.js';
import { nota1, SITUACOES } from '@/util/formatar.js';
import {
  colunasProvas, disciplinasPorPerigo, evolucaoDisciplinas, linhasTrimestre, pontosEvolucao, resumoTrimestres, textoAlvo,
} from '@/util/portal.js';

// Notas (ou avaliação descritiva, ou estágio). No topo, a mini pauta: em cada trimestre publicado, o MAC, a prova do
// professor, a prova trimestral e a MT de cada disciplina; em «Ano», a MT dos três trimestres e a nota final.
// Por baixo: a situação no fim do ano, «Quanto preciso?» e a evolução. Só os trimestres que a escola já publicou.
const { r, ehAluno, leitor, negativa } = useDadosPortal();

const trimestres = computed(() => (r.value?.tipo === 'notas'
  ? resumoTrimestres(r.value.disciplinas, r.value.trimestresPublicados, r.value.matricula.notaMinimaAprovacao) : []));
const mediaDe = (t) => trimestres.value.find((x) => x.trimestre === t);

// «Quanto preciso?»: a nota mínima no que falta para cada disciplina ficar positiva (as em perigo primeiro)
const alvo = (d) => textoAlvo(d.alvo, leitor.value);
const porPerigo = computed(() => (r.value?.tipo === 'notas' ? disciplinasPorPerigo(r.value.disciplinas) : []));
const emPerigo = computed(() => porPerigo.value.filter((d) => alvo(d).emPerigo));
const precisaTexto = (d) => (d.alvo.estado === 'garantida' ? '✓' : d.alvo.estado === 'impossivel' ? '—' : nota1(d.alvo.precisa));

// Evolução: média geral por trimestre (gráfico) e cada disciplina entre os dois últimos trimestres (▲▼)
const evolucao = computed(() => (r.value?.tipo === 'notas' ? evolucaoDisciplinas(r.value.disciplinas, r.value.trimestresPublicados) : null));
const SETA = { sobe: { simbolo: '▲', classe: 'text-success', texto: 'subiu' }, desce: { simbolo: '▼', classe: 'text-danger', texto: 'desceu' },
  igual: { simbolo: '=', classe: 'text-body-secondary', texto: 'igual' } };
const grafico = computed(() => (r.value ? pontosEvolucao(trimestres.value, { maximo: r.value.matricula.escalaMaxima }) : null));
const linha = computed(() => grafico.value?.pontos.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ') ?? '');

// Mini pauta: um trimestre publicado (MAC, provas e MT) ou o ano (as MT e a nota final). Abre no último publicado.
const vista = ref('ano');
watch(() => r.value?.trimestresPublicados.join(), () => {
  const l = r.value?.trimestresPublicados ?? [];
  vista.value = l.length ? l.at(-1) : 'ano';
}, { immediate: true });
const provas = computed(() => colunasProvas(r.value?.nomesProvas));
const linhas = computed(() => (r.value?.tipo === 'notas' && vista.value !== 'ano' ? linhasTrimestre(r.value.disciplinas, vista.value) : []));
const soMac = computed(() => linhas.value.some((l) => l.soMac));

// Boletim em PDF: do trimestre que se está a ver (em «Ano», do último publicado)
const trimestreBoletim = computed(() => (vista.value === 'ano' ? r.value?.trimestresPublicados.at(-1) : vista.value) ?? null);
const boletim = () => descarregar(`/portal/alunos/${r.value.aluno.id}/boletim`,
  `boletim-${trimestreBoletim.value}-trimestre.pdf`, { trimestre: trimestreBoletim.value });
</script>

<template>
  <div class="vstack gap-3">
    <!-- A mini pauta (as notas de cada trimestre) fica sempre no topo; o resto vem por baixo -->
    <section v-if="r.tipo === 'notas'" class="card shadow-sm" aria-labelledby="t-notas">
      <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
        <h2 id="t-notas" class="h6 mb-0">{{ ehAluno ? 'As minhas notas' : 'Notas' }}
          <span class="small fw-normal text-body-secondary">· escala 0–{{ r.matricula.escalaMaxima }}</span></h2>
        <button v-if="r.trimestresPublicados.length" type="button" class="btn btn-sm btn-outline-primary text-nowrap" data-boletim
                @click="boletim">Boletim do {{ trimestreBoletim }}.º T (PDF)</button>
      </div>
      <div v-if="r.trimestresPublicados.length" class="px-3 pt-3">
        <div class="btn-group btn-group-sm w-100 vistas" role="group" aria-label="Mini pauta">
          <template v-for="v in [...r.trimestresPublicados, 'ano']" :key="v">
            <input :id="`vista-${v}`" v-model="vista" class="btn-check" type="radio" name="vista-notas" :value="v" />
            <label class="btn btn-outline-primary" :for="`vista-${v}`">{{ v === 'ano' ? 'Ano' : `${v}.º trimestre` }}</label>
          </template>
        </div>
      </div>
      <!-- Um trimestre: MAC, as duas provas e a MT de cada disciplina -->
      <div v-if="vista !== 'ano'" class="table-responsive" data-mini-pauta-trimestre>
        <table class="table table-sm mb-0 text-center align-middle tabela-notas">
          <thead><tr>
            <th class="text-start">Disciplina</th>
            <th><abbr title="Média das avaliações contínuas">MAC</abbr></th>
            <th v-for="p in provas" :key="p.curto"><abbr :title="p.longo">{{ p.curto }}</abbr></th>
            <th><abbr title="Média do trimestre">MT</abbr></th>
          </tr></thead>
          <tbody>
            <tr v-for="l in linhas" :key="l.sigla">
              <td class="text-start">{{ l.nome }}</td>
              <td :class="{ negativa: negativa(l.mac) }">{{ nota1(l.mac) }}</td>
              <td :class="{ negativa: negativa(l.npp) }">{{ nota1(l.npp) }}</td>
              <td :class="{ negativa: negativa(l.npt) }">{{ nota1(l.npt) }}</td>
              <td class="fw-semibold" :class="{ negativa: negativa(l.mt) }">{{ nota1(l.mt) }}</td>
            </tr>
          </tbody>
          <tfoot v-if="mediaDe(vista)">
            <tr class="fw-semibold">
              <td class="text-start" colspan="4">Média das MT</td>
              <td :class="{ negativa: negativa(mediaDe(vista).media) }">{{ nota1(mediaDe(vista).media) }}</td>
            </tr>
            <tr class="small text-body-secondary">
              <td class="text-start" colspan="4">Negativas</td>
              <td :class="{ 'text-danger fw-semibold': mediaDe(vista).negativas }">{{ mediaDe(vista).negativas }}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <!-- O ano: a MT de cada trimestre, o exame, a nota final e «Preciso» -->
      <div v-else class="table-responsive" data-mini-pauta-ano>
        <table class="table table-sm mb-0 text-center align-middle tabela-notas">
          <thead><tr><th class="text-start">Disciplina</th><th>1.º T</th><th>2.º T</th><th>3.º T</th><th v-if="r.classeDeExame">Exame</th><th>Final</th>
            <th v-if="porPerigo.length" title="Nota mínima que falta para a positiva">Preciso</th></tr></thead>
          <tbody>
            <tr v-for="d in r.disciplinas" :key="d.sigla">
              <td class="text-start">{{ d.nome }}</td>
              <td v-for="(t, i) in d.trimestres" :key="i" :class="{ negativa: negativa(t) }">{{ nota1(t) }}</td>
              <td v-if="r.classeDeExame">{{ d.exame ?? '—' }}</td>
              <td class="fw-semibold" :class="{ negativa: negativa(d.notaFinal) }">{{ d.notaFinal ?? '—' }}</td>
              <td v-if="porPerigo.length" :title="d.alvo ? alvo(d).texto : ''">
                <span v-if="d.alvo" class="badge" :class="alvo(d).classe">{{ precisaTexto(d) }}</span>
              </td>
            </tr>
          </tbody>
          <tfoot v-if="trimestres.length">
            <tr class="fw-semibold">
              <td class="text-start">Média</td>
              <td v-for="t in [1, 2, 3]" :key="t" :class="{ negativa: negativa(mediaDe(t)?.media) }">{{ nota1(mediaDe(t)?.media) }}</td>
              <td v-if="r.classeDeExame"></td><td></td><td v-if="porPerigo.length"></td>
            </tr>
            <tr class="small text-body-secondary">
              <td class="text-start">Negativas</td>
              <td v-for="t in [1, 2, 3]" :key="t" :class="{ 'text-danger fw-semibold': mediaDe(t)?.negativas }">{{ mediaDe(t)?.negativas ?? '—' }}</td>
              <td v-if="r.classeDeExame"></td><td></td><td v-if="porPerigo.length"></td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div class="card-footer small text-body-secondary">
        <p v-if="vista !== 'ano'" class="mb-1">
          MAC: média das avaliações contínuas · <template v-for="p in provas" :key="p.curto">{{ p.curto }}: {{ p.longo.toLowerCase() }} · </template>MT: média do trimestre.
          <template v-if="soMac"> Neste trimestre da classe de exame só conta o MAC.</template>
        </p>
        <template v-if="r.trimestresPublicados.length">Publicados: {{ r.trimestresPublicados.map((t) => `${t}.º`).join(', ') }} trimestre.</template>
        <template v-else>Ainda nenhum trimestre foi publicado.</template>
        Abaixo de {{ r.matricula.notaMinimaAprovacao }} é negativa (a vermelho). As notas aparecem depois de a escola publicar cada trimestre;
        a nota final aparece com o 3.º trimestre.
        <template v-if="porPerigo.length"> «Preciso»: a nota mínima no que falta para a positiva (a amarelo, as disciplinas em perigo).</template>
      </div>
    </section>
    <section v-else-if="r.tipo === 'descritiva'" class="card shadow-sm">
      <div class="card-header"><h2 class="h6 mb-0">Avaliação descritiva</h2></div>
      <ul class="list-group list-group-flush">
        <li v-for="d in r.descritivas" :key="d.trimestre" class="list-group-item"><strong>{{ d.trimestre }}.º trimestre:</strong> {{ d.texto }}</li>
        <li v-if="!r.descritivas.length" class="list-group-item text-body-secondary">Ainda nenhum trimestre foi publicado.</li>
      </ul>
    </section>
    <section v-else-if="r.tipo === 'estagio'" class="card shadow-sm">
      <div class="card-header"><h2 class="h6 mb-0">Estágio e Trabalho de Fim de Curso</h2></div>
      <div class="card-body">
        <p v-if="!r.estagio" class="text-body-secondary mb-0">O estágio ainda não foi registado.</p>
        <dl v-else class="row mb-0">
          <dt class="col-5">Entidade</dt><dd class="col-7">{{ r.estagio.entidade }}</dd>
          <dt class="col-5">Nota do estágio</dt><dd class="col-7">{{ r.estagio.nota ?? '—' }}</dd>
          <dt class="col-5">TFC</dt><dd class="col-7">{{ r.estagio.tfcTema ?? '—' }} · {{ r.estagio.tfcNota ?? '—' }}</dd>
          <dt class="col-5">Curso</dt><dd class="col-7">{{ r.estagio.cursoConcluido ? 'Concluído' : 'Por concluir' }}</dd>
        </dl>
      </div>
    </section>

    <div v-if="r.situacao" class="alert d-flex flex-wrap gap-2 align-items-center mb-0"
         :class="r.situacao.situacao === 'transita' ? 'alert-success' : r.situacao.situacao === 'pendente' ? 'alert-secondary' : 'alert-danger'" role="status">
      <strong>{{ ehAluno ? 'A minha situação' : 'Situação' }} no fim do ano: {{ SITUACOES[r.situacao.situacao]?.texto }}</strong>
      <span v-if="r.situacao.motivos.length" class="small">({{ r.situacao.motivos.join(' ') }})</span>
    </div>


    <section v-if="porPerigo.length" class="card shadow-sm" aria-labelledby="t-quanto" data-quanto-preciso>
      <div class="card-header d-flex justify-content-between align-items-center gap-2">
        <h2 id="t-quanto" class="h6 mb-0">{{ ehAluno ? 'Quanto preciso?' : `Quanto precisa ${leitor.nome}?` }}</h2>
        <span class="small" :class="emPerigo.length ? 'text-danger fw-semibold' : 'text-success'">
          {{ emPerigo.length ? `${emPerigo.length} ${emPerigo.length === 1 ? 'disciplina em perigo' : 'disciplinas em perigo'}` : 'Tudo no bom caminho' }}</span>
      </div>
      <ul class="list-group list-group-flush small">
        <li v-for="d in (emPerigo.length ? emPerigo : porPerigo).slice(0, 4)" :key="d.sigla" class="list-group-item d-flex gap-2 align-items-start"
            :class="{ 'perigo': alvo(d).emPerigo }">
          <span class="badge mt-1" :class="alvo(d).classe">{{ alvo(d).etiqueta }}</span>
          <span><strong>{{ d.nome }}</strong><br />{{ alvo(d).texto }}</span>
        </li>
      </ul>
      <div class="card-footer small text-body-secondary">A coluna «Preciso» da tabela tem todas as disciplinas. Conta feita com as notas já publicadas.</div>
    </section>

    <section v-if="r.tipo === 'notas' && trimestres.length" class="card shadow-sm" aria-labelledby="t-evolucao" data-evolucao>
      <div class="card-header"><h2 id="t-evolucao" class="h6 mb-0">{{ ehAluno ? 'A minha evolução' : 'Evolução' }}</h2></div>
      <div class="card-body row g-3 align-items-center">
        <figure class="col-md-5 mb-0">
          <svg :viewBox="`0 0 280 120`" class="grafico" role="img"
               :aria-label="`Média geral por trimestre: ${trimestres.map((t) => `${t.trimestre}.º ${nota1(t.media)}`).join(', ')}`">
            <line x1="24" x2="256" :y1="grafico.y(r.matricula.notaMinimaAprovacao)" :y2="grafico.y(r.matricula.notaMinimaAprovacao)" class="referencia" />
            <text x="256" :y="grafico.y(r.matricula.notaMinimaAprovacao) - 4" text-anchor="end" class="rotulo-ref">positiva ({{ r.matricula.notaMinimaAprovacao }})</text>
            <line x1="24" x2="256" y1="96" y2="96" class="base" />
            <path v-if="grafico.pontos.length > 1" :d="linha" class="linha" />
            <g v-for="p in grafico.pontos" :key="p.trimestre">
              <circle :cx="p.x" :cy="p.y" r="5" class="ponto" :class="{ negativo: negativa(p.media) }" />
              <circle :cx="p.x" :cy="p.y" r="14" class="alvo-toque"><title>{{ p.trimestre }}.º trimestre: média {{ nota1(p.media) }}</title></circle>
            </g>
            <text v-for="p in grafico.pontos.slice(-1)" :key="`v${p.trimestre}`" :x="p.x" :y="p.y - 10" text-anchor="middle" class="valor">{{ nota1(p.media) }}</text>
            <text v-for="e in grafico.eixo" :key="e.trimestre" :x="e.x" y="114" text-anchor="middle" class="eixo">{{ e.trimestre }}.º T</text>
          </svg>
          <figcaption class="small text-body-secondary text-center">Média geral de cada trimestre publicado</figcaption>
        </figure>
        <div class="col-md-7">
          <p v-if="!evolucao" class="small text-body-secondary mb-0">A comparação por disciplina aparece quando houver dois trimestres publicados.</p>
          <template v-else>
            <p class="small text-body-secondary mb-2">Do {{ evolucao.de }}.º para o {{ evolucao.para }}.º trimestre:</p>
            <ul class="list-unstyled evolucao mb-0 small">
              <li v-for="l in evolucao.linhas" :key="l.sigla" class="d-flex justify-content-between gap-2">
                <span>{{ l.nome }}</span>
                <span class="text-nowrap">
                  {{ nota1(l.antes) }} → <strong :class="{ 'text-danger': negativa(l.depois) }">{{ nota1(l.depois) }}</strong>
                  <span :class="SETA[l.sentido].classe" :title="SETA[l.sentido].texto" class="ms-1">
                    {{ SETA[l.sentido].simbolo }}<template v-if="l.diferenca"> {{ nota1(Math.abs(l.diferenca)) }}</template>
                    <span class="visually-hidden">{{ SETA[l.sentido].texto }}</span></span>
                </span>
              </li>
            </ul>
          </template>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.tabela-notas tfoot td { border-top: 2px solid var(--ge-borda); }
.tabela-notas abbr { text-decoration: none; cursor: help; }
.vistas .btn { white-space: nowrap; }
.perigo { background: #fffaf0; }
.grafico { width: 100%; max-width: 320px; height: auto; display: block; margin: 0 auto; overflow: visible; }
.grafico .linha { fill: none; stroke: var(--ge-azul); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.grafico .ponto { fill: var(--ge-azul); stroke: var(--bs-body-bg); stroke-width: 2; }
.grafico .ponto.negativo { fill: var(--bs-danger); }
.grafico .alvo-toque { fill: transparent; cursor: default; }
.grafico .referencia { stroke: var(--bs-secondary-color); stroke-width: 1; stroke-dasharray: 4 4; opacity: 0.6; }
.grafico .base { stroke: var(--ge-borda); stroke-width: 1; }
.grafico text { font-size: 10px; fill: var(--bs-secondary-color); }
.grafico .valor { font-size: 12px; font-weight: 700; fill: var(--bs-body-color); }
.evolucao li { padding: 0.2rem 0; border-bottom: 1px solid var(--bs-border-color-translucent); }
.evolucao li:last-child { border-bottom: 0; }
</style>
