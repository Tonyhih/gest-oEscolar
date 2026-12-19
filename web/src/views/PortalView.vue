<script setup>
import BloqueioAparelho from '@/components/BloqueioAparelho.vue';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, descarregar } from '@/api/cliente.js';
import { usePedido } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { data as fData, kz, nota1, SITUACOES, TURNOS } from '@/util/formatar.js';
import {
  aulasDoDia, disciplinasPorPerigo, dividirPropinas, evolucaoDisciplinas, faltasPorMes, nomeDia, pontosEvolucao, proximosDias,
  quandoE, resumoTrimestres, textoAlertaFaltas, textoAlvo,
} from '@/util/portal.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import GrelhaHorario from '@/components/GrelhaHorario.vue';
import AvisosPortal from '@/components/AvisosPortal.vue';

// Portal do encarregado de educação e do aluno: só o que a escola já publicou.
// Em separadores: Resumo · Notas · Faltas · Horário · Propinas · Escola. O aluno lê tudo na primeira pessoa
// («As minhas notas», «Fala com o teu director de turma»); o encarregado lê sobre o educando.
const auth = useAutenticacao();
const route = useRoute();
const router = useRouter();
const ehAluno = computed(() => auth.perfil === 'aluno');

const educandos = usePedido(() => api.get('/portal/educandos'), { inicial: [] });
const escolhido = ref('');
watch(() => educandos.dados.value, (l) => {
  if (escolhido.value || !l.length) return;
  escolhido.value = l.some((a) => a.id === route.query.aluno) ? route.query.aluno : l[0].id;
});
const resumo = usePedido(() => (escolhido.value ? api.get(`/portal/alunos/${escolhido.value}`) : Promise.resolve(null)), { imediato: false });
watch(escolhido, (id) => {
  resumo.executar();
  if (educandos.dados.value.length > 1) router.replace({ query: { ...route.query, aluno: id } });
});
const r = computed(() => resumo.dados.value);
const iniciais = (nome) => nome.split(/\s+/).filter(Boolean).filter((_, i, l) => i === 0 || i === l.length - 1).map((p) => p[0]).join('').toUpperCase();
const primeiroNome = (nome) => nome.split(/\s+/)[0];
/** Quem lê: o aluno (por «tu») ou o encarregado (sobre o educando, pelo primeiro nome). */
const leitor = computed(() => ({ aluno: ehAluno.value, nome: r.value ? primeiroNome(r.value.aluno.nome) : '' }));

// ---------------------------------------------------------------- Separadores
const separadores = computed(() => {
  const x = r.value;
  if (!x?.matricula) return [];
  return [
    { id: 'resumo', texto: 'Resumo' },
    { id: 'notas', texto: x.tipo === 'notas' ? 'Notas' : x.tipo === 'descritiva' ? 'Avaliação' : 'Estágio' },
    { id: 'faltas', texto: 'Faltas' },
    ...(x.horario?.aulas.length ? [{ id: 'horario', texto: 'Horário' }] : []),
    ...(x.financas ? [{ id: 'propinas', texto: 'Propinas' }] : []),
    { id: 'escola', texto: 'Escola' },
  ];
});
const activo = computed(() => (separadores.value.some((s) => s.id === route.query.separador) ? route.query.separador : 'resumo'));
function abrir(id, foco = false) {
  if (id !== activo.value) router.replace({ query: { ...route.query, separador: id === 'resumo' ? undefined : id } });
  window.scrollTo({ top: 0 });
  if (foco) setTimeout(() => document.getElementById(`sep-${id}`)?.focus());
}
function teclaSeparador(e) {
  const ids = separadores.value.map((s) => s.id);
  const i = ids.indexOf(activo.value);
  const novo = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: ids.length - 1 }[e.key];
  if (novo === undefined) return;
  e.preventDefault();
  abrir(ids[(novo + ids.length) % ids.length], true);
}

// ---------------------------------------------------------------- Notas
const negativa = (v) => v !== null && v !== undefined && r.value && v < r.value.matricula.notaMinimaAprovacao;
const trimestres = computed(() => (r.value?.tipo === 'notas'
  ? resumoTrimestres(r.value.disciplinas, r.value.trimestresPublicados, r.value.matricula.notaMinimaAprovacao) : []));
const ultimo = computed(() => trimestres.value.at(-1) ?? null);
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

// Boletim do trimestre em PDF
const trimestreBoletim = ref(null);
watch(() => r.value?.trimestresPublicados, (l) => { trimestreBoletim.value = l?.at(-1) ?? null; }, { immediate: true });
const boletim = () => descarregar(`/portal/alunos/${r.value.aluno.id}/boletim`,
  `boletim-${trimestreBoletim.value}-trimestre.pdf`, { trimestre: trimestreBoletim.value });

// ---------------------------------------------------------------- Faltas
const faltas = computed(() => {
  const m = new Map();
  for (const f of r.value?.faltas ?? []) {
    const t = m.get(f.sigla) ?? { nome: f.nome, justificadas: 0, injustificadas: 0, disciplinares: 0 };
    t.justificadas += f.justificadas;
    t.injustificadas += f.injustificadas;
    t.disciplinares += f.disciplinares ?? 0;
    m.set(f.sigla, t);
  }
  return [...m.values()];
});
const totalFaltas = computed(() => faltas.value.reduce((t, f) => ({
  injustificadas: t.injustificadas + f.injustificadas, justificadas: t.justificadas + f.justificadas,
  disciplinares: t.disciplinares + f.disciplinares,
}), { injustificadas: 0, justificadas: 0, disciplinares: 0 }));
const meses = computed(() => faltasPorMes(r.value?.faltasLista ?? []));
const ESTADO_FALTA = { injustificada: { texto: 'injustificada', classe: 'text-bg-warning' }, justificada: { texto: 'justificada', classe: 'text-bg-light border' } };

// ---------------------------------------------------------------- Horário
const dias = computed(() => proximosDias(r.value?.horario?.aulas ?? []));
const diaMovel = ref(0); // no telemóvel, um dia de cada vez
watch(() => r.value?.horario, (h) => { diaMovel.value = proximosDias(h?.aulas ?? [])[0]?.dia ?? 1; }, { immediate: true });
const diasDaSemana = computed(() => [...new Set((r.value?.horario?.aulas ?? []).map((a) => a.dia))].sort());
const DIA_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

// ---------------------------------------------------------------- Propinas
const propinas = computed(() => dividirPropinas(r.value?.financas?.pendentes ?? []));
const verFuturas = ref(false);
const recibo = (p) => descarregar(`/portal/pagamentos/${p.id}/recibo`, `recibo-${p.numeroTexto.replace('/', '-')}.pdf`);
</script>

<template>
  <h1 class="h4 mb-3">{{ ehAluno ? 'O meu portal' : 'Os meus educandos' }}</h1>

  <EstadoPedido :carregando="educandos.carregando.value" :erro="educandos.erro.value" :vazio="educandos.dados.value.length === 0"
                :texto-vazio="ehAluno ? 'A tua conta ainda não está ligada à tua ficha. Fala com a secretaria da escola.' : 'Ainda não há alunos ligados a esta conta. Fale com a secretaria da escola.'" @repetir="educandos.executar()">
    <!-- Escolha do educando -->
    <div v-if="educandos.dados.value.length > 1" class="educandos mb-3" role="group" aria-label="Educando">
      <button v-for="a in educandos.dados.value" :key="a.id" type="button" class="educando" :class="{ activo: escolhido === a.id }"
              :aria-pressed="escolhido === a.id" @click="escolhido = a.id">
        <span class="avatar">{{ iniciais(a.nome) }}</span><span>{{ a.nome }}</span>
      </button>
    </div>

    <EstadoPedido :carregando="resumo.carregando.value && !r" :erro="resumo.erro.value" @repetir="resumo.executar()">
      <template v-if="r">
        <!-- Cabeçalho do aluno -->
        <header class="cabecalho card shadow-sm mb-3">
          <div class="card-body d-flex align-items-center gap-3">
            <span class="avatar grande" aria-hidden="true">{{ iniciais(r.aluno.nome) }}</span>
            <div class="flex-grow-1 min-w-0">
              <h2 class="h5 mb-0">{{ r.aluno.nome }}</h2>
              <p v-if="!r.matricula" class="text-body-secondary small mb-0">Sem matrícula activa.</p>
              <p v-else class="text-body-secondary small mb-0">
                {{ r.matricula.turma }} · {{ TURNOS[r.matricula.turno] }} · {{ r.matricula.anoLectivo }} · processo {{ r.aluno.numeroProcesso }}
                <template v-if="r.matricula.directorTurma"><br />Director(a) de turma: {{ r.matricula.directorTurma }}</template>
              </p>
            </div>
          </div>
        </header>

        <template v-if="r.matricula">
          <ul class="nav nav-tabs portal-separadores mb-3" role="tablist" aria-label="Portal" @keydown="teclaSeparador">
            <li v-for="sep in separadores" :key="sep.id" class="nav-item" role="presentation">
              <button :id="`sep-${sep.id}`" type="button" class="nav-link" :class="{ active: activo === sep.id }" role="tab"
                      :aria-selected="activo === sep.id" :aria-controls="`painel-${sep.id}`" :tabindex="activo === sep.id ? 0 : -1"
                      @click="abrir(sep.id)">
                {{ sep.texto }}
                <span v-if="sep.id === 'propinas' && r.financas?.totais.emAtraso > 0" class="ponto-alerta" aria-label="em atraso"></span>
              </button>
            </li>
          </ul>

          <!-- ============================================================ Resumo -->
          <div v-if="activo === 'resumo'" id="painel-resumo" role="tabpanel" aria-labelledby="sep-resumo">
            <div v-if="r.situacao" class="alert d-flex flex-wrap gap-2 align-items-center"
                 :class="r.situacao.situacao === 'transita' ? 'alert-success' : r.situacao.situacao === 'pendente' ? 'alert-secondary' : 'alert-danger'" role="status">
              <strong>{{ ehAluno ? 'A minha situação' : 'Situação' }} no fim do ano: {{ SITUACOES[r.situacao.situacao]?.texto }}</strong>
              <span v-if="r.situacao.motivos.length" class="small">({{ r.situacao.motivos.join(' ') }})</span>
            </div>

            <div v-for="a in r.alertasFaltas ?? []" :key="a.sigla" class="alert alert-warning d-flex gap-2 align-items-start py-2" role="status" data-alerta-faltas>
              <span aria-hidden="true">⚠</span><span>{{ textoAlertaFaltas(a, leitor) }}</span>
            </div>

            <div class="row g-2 g-md-3 mb-3 indicadores">
              <div v-if="r.tipo === 'notas'" class="col-6 col-lg-3">
                <button type="button" class="indicador" data-indicador="notas" @click="abrir('notas')">
                  <span class="rotulo">{{ ultimo ? `${ehAluno ? 'A minha média' : 'Média'} do ${ultimo.trimestre}.º trimestre` : ehAluno ? 'As minhas notas' : 'Notas' }}</span>
                  <span class="valor" :class="{ 'text-danger': ultimo && negativa(ultimo.media) }">{{ ultimo ? nota1(ultimo.media) : '—' }}</span>
                  <span class="detalhe" :class="{ 'text-danger': ultimo?.negativas }">
                    {{ !ultimo ? 'Ainda sem notas publicadas' : ultimo.negativas ? `${ultimo.negativas} ${ultimo.negativas === 1 ? 'negativa' : 'negativas'}` : 'Sem negativas' }}</span>
                </button>
              </div>
              <div class="col-6 col-lg-3">
                <button type="button" class="indicador" data-indicador="faltas" @click="abrir('faltas')">
                  <span class="rotulo">Faltas injustificadas</span>
                  <span class="valor" :class="{ 'text-danger': totalFaltas.injustificadas }">{{ totalFaltas.injustificadas }}</span>
                  <span class="detalhe" :class="{ 'text-danger': totalFaltas.disciplinares }">
                    {{ totalFaltas.disciplinares ? `${totalFaltas.disciplinares} vermelha(s) · ` : '' }}{{ totalFaltas.justificadas }} justificada(s)</span>
                </button>
              </div>
              <div v-if="r.financas" class="col-6 col-lg-3">
                <button type="button" class="indicador" data-indicador="propinas" @click="abrir('propinas')">
                  <span class="rotulo">Propinas em atraso</span>
                  <span class="valor" :class="{ 'text-danger': r.financas.totais.emAtraso > 0 }">{{ kz(r.financas.totais.emAtraso) }}</span>
                  <span class="detalhe">{{ propinas.proxima ? `Próxima: ${fData(propinas.proxima.vencimento)}` : propinas.atraso.length ? `${propinas.atraso.length} por pagar` : 'Tudo pago' }}</span>
                </button>
              </div>
              <div class="col-6 col-lg-3">
                <button type="button" class="indicador" @click="abrir(dias.length ? 'horario' : 'escola')">
                  <span class="rotulo">{{ dias[0]?.rotulo ?? 'Aulas' }}</span>
                  <span class="valor">{{ dias.length ? aulasDoDia(r.horario, dias[0].dia).length : '—' }}</span>
                  <span class="detalhe">{{ dias.length ? (aulasDoDia(r.horario, dias[0].dia).length === 1 ? 'tempo de aula' : 'tempos de aula') : 'Horário por publicar' }}</span>
                </button>
              </div>
            </div>

            <div class="row g-3">
              <div class="col-lg-7 vstack gap-3">
                <section v-if="porPerigo.length" class="card shadow-sm" aria-labelledby="t-quanto" data-quanto-preciso>
                  <div class="card-header d-flex justify-content-between align-items-center gap-2">
                    <h3 id="t-quanto" class="h6 mb-0">{{ ehAluno ? 'Quanto preciso?' : `Quanto precisa ${leitor.nome}?` }}</h3>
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
                  <div class="card-footer small">
                    <button type="button" class="btn btn-link btn-sm p-0" @click="abrir('notas')">Ver todas as disciplinas</button>
                    <span class="text-body-secondary"> · conta feita com as notas já publicadas.</span>
                  </div>
                </section>
                <AvisosPortal :aluno="r.aluno.id" @abrir="abrir" />
              </div>
              <!-- No telemóvel, as aulas de hoje vêm antes dos avisos -->
              <div class="col-lg-5 order-first order-lg-last vstack gap-3">
                <section v-if="r.proximasProvas?.length" class="card shadow-sm" aria-labelledby="t-provas" data-proximas-provas>
                  <div class="card-header"><h3 id="t-provas" class="h6 mb-0">Próximas provas</h3></div>
                  <ul class="list-group list-group-flush small">
                    <li v-for="p in r.proximasProvas" :key="`${p.data}-${p.sigla}-${p.prova}`" class="list-group-item d-flex gap-3">
                      <span class="hora">{{ fData(p.data).slice(0, 5) }}</span>
                      <span><strong>{{ p.disciplina }}</strong> · {{ p.nome }}<br />
                        <span class="text-body-secondary">{{ quandoE(p.data) }}</span></span>
                    </li>
                  </ul>
                </section>
                <section v-for="d in dias" :key="d.dia" class="card shadow-sm" :aria-label="`Aulas: ${d.rotulo}`">
                  <div class="card-header d-flex justify-content-between">
                    <h3 class="h6 mb-0">{{ d.rotulo }}</h3>
                    <span v-if="d.rotulo !== nomeDia(d.dia)" class="small text-body-secondary">{{ nomeDia(d.dia) }}</span>
                  </div>
                  <ul class="list-group list-group-flush small">
                    <li v-for="a in aulasDoDia(r.horario, d.dia)" :key="a.tempo" class="list-group-item d-flex gap-3">
                      <span class="hora">{{ a.inicio }}</span><span><strong>{{ a.disciplina.nome }}</strong><br /><span class="text-body-secondary">{{ a.professor.nome }}</span></span>
                    </li>
                  </ul>
                </section>
                <p v-if="!dias.length" class="small text-body-secondary mb-0">O horário da turma ainda não foi publicado.</p>
              </div>
            </div>
          </div>

          <!-- ============================================================ Notas -->
          <div v-if="activo === 'notas'" id="painel-notas" role="tabpanel" aria-labelledby="sep-notas">
            <section v-if="r.tipo === 'notas'" class="card shadow-sm" aria-labelledby="t-notas">
              <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
                <h3 id="t-notas" class="h6 mb-0">{{ ehAluno ? 'As minhas notas' : 'Notas' }} (média de cada trimestre, escala 0–{{ r.matricula.escalaMaxima }})</h3>
                <div v-if="r.trimestresPublicados.length" class="d-flex gap-2 align-items-center" data-boletim>
                  <label for="boletim-trimestre" class="visually-hidden">Trimestre do boletim</label>
                  <select id="boletim-trimestre" v-model.number="trimestreBoletim" class="form-select form-select-sm w-auto">
                    <option v-for="t in r.trimestresPublicados" :key="t" :value="t">{{ t }}.º trimestre</option>
                  </select>
                  <button type="button" class="btn btn-sm btn-outline-primary text-nowrap" @click="boletim">Boletim em PDF</button>
                </div>
              </div>
              <div class="table-responsive">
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
                <template v-if="r.trimestresPublicados.length">Publicados: {{ r.trimestresPublicados.map((t) => `${t}.º`).join(', ') }} trimestre.</template>
                <template v-else>Ainda nenhum trimestre foi publicado.</template>
                Abaixo de {{ r.matricula.notaMinimaAprovacao }} é negativa (a vermelho). As notas aparecem depois de a escola publicar cada trimestre;
                a nota final aparece com o 3.º trimestre.
                <template v-if="porPerigo.length"> «Preciso»: a nota mínima no que falta para a positiva (a amarelo, as disciplinas em perigo).</template>
              </div>
            </section>

            <section v-if="r.tipo === 'notas' && trimestres.length" class="card shadow-sm mt-3" aria-labelledby="t-evolucao" data-evolucao>
              <div class="card-header"><h3 id="t-evolucao" class="h6 mb-0">{{ ehAluno ? 'A minha evolução' : 'Evolução' }}</h3></div>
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

            <section v-else-if="r.tipo === 'descritiva'" class="card shadow-sm">
              <div class="card-header"><h3 class="h6 mb-0">Avaliação descritiva</h3></div>
              <ul class="list-group list-group-flush">
                <li v-for="d in r.descritivas" :key="d.trimestre" class="list-group-item"><strong>{{ d.trimestre }}.º trimestre:</strong> {{ d.texto }}</li>
                <li v-if="!r.descritivas.length" class="list-group-item text-body-secondary">Ainda nenhum trimestre foi publicado.</li>
              </ul>
            </section>

            <section v-else-if="r.tipo === 'estagio'" class="card shadow-sm">
              <div class="card-header"><h3 class="h6 mb-0">Estágio e Trabalho de Fim de Curso</h3></div>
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
          </div>

          <!-- ============================================================ Faltas -->
          <div v-if="activo === 'faltas'" id="painel-faltas" class="row g-3" role="tabpanel" aria-labelledby="sep-faltas">
            <section class="col-lg-6" aria-labelledby="t-faltas-datas">
              <div class="card shadow-sm h-100">
                <div class="card-header"><h3 id="t-faltas-datas" class="h6 mb-0">Faltas, dia a dia</h3></div>
                <div v-for="g in meses" :key="g.chave">
                  <div class="mes">{{ g.titulo }}</div>
                  <ul class="list-group list-group-flush small">
                    <li v-for="f in g.faltas" :key="f.id" class="list-group-item" data-falta>
                      <div class="d-flex justify-content-between gap-2">
                        <span><span class="data-falta">{{ fData(f.data).slice(0, 5) }}</span> {{ f.disciplina }}</span>
                        <span v-if="f.tipo === 'disciplinar'" class="badge text-bg-danger align-self-start">falta vermelha</span>
                        <span v-else class="badge align-self-start" :class="ESTADO_FALTA[f.estado]?.classe">{{ ESTADO_FALTA[f.estado]?.texto }}</span>
                      </div>
                      <div v-if="f.ocorrencia" class="text-danger mt-1">{{ f.ocorrencia }}</div>
                      <div v-else-if="f.estado === 'justificada' && f.motivo" class="text-body-secondary mt-1">Motivo: {{ f.motivo }}</div>
                    </li>
                  </ul>
                </div>
                <p v-if="!meses.length" class="card-body text-body-secondary mb-0">Sem faltas registadas. Muito bem!</p>
              </div>
            </section>
            <section class="col-lg-6" aria-labelledby="t-faltas">
              <div class="card shadow-sm">
                <div class="card-header"><h3 id="t-faltas" class="h6 mb-0">Totais por disciplina</h3></div>
                <div class="table-responsive">
                  <table class="table table-sm mb-0 text-center">
                    <thead><tr><th class="text-start">Disciplina</th><th>Justif.</th><th>Injustif.</th><th>Vermelhas</th></tr></thead>
                    <tbody>
                      <tr v-for="f in faltas" :key="f.nome">
                        <td class="text-start">{{ f.nome }}</td><td>{{ f.justificadas }}</td>
                        <td :class="{ 'text-danger fw-semibold': f.injustificadas > 0 }">{{ f.injustificadas }}</td>
                        <td><span v-if="f.disciplinares" class="badge text-bg-danger">{{ f.disciplinares }}</span><template v-else>0</template></td>
                      </tr>
                      <tr v-if="!faltas.length"><td colspan="4" class="text-body-secondary">Sem faltas registadas.</td></tr>
                    </tbody>
                  </table>
                </div>
                <div class="card-footer small text-body-secondary">
                  {{ ehAluno ? 'Para justificar uma falta, fala com o teu director de turma' : 'Para justificar uma falta, fale com o(a) director(a) de turma' }}<template
                    v-if="r.matricula.directorTurma"> ({{ r.matricula.directorTurma }})</template>.
                  As faltas vermelhas (disciplinares) não se justificam.
                </div>
              </div>
            </section>
          </div>

          <!-- ============================================================ Horário -->
          <div v-if="activo === 'horario' && r.horario" id="painel-horario" role="tabpanel" aria-labelledby="sep-horario">
            <!-- Telemóvel: um dia de cada vez -->
            <section class="card shadow-sm d-md-none" aria-label="Horário por dia">
              <div class="card-header">
                <div class="btn-group w-100" role="group" aria-label="Dia da semana">
                  <button v-for="d in diasDaSemana" :key="d" type="button" class="btn btn-sm"
                          :class="diaMovel === d ? 'btn-primary' : 'btn-outline-primary'" :aria-pressed="diaMovel === d" @click="diaMovel = d">
                    {{ DIA_CURTO[d] }}</button>
                </div>
              </div>
              <ul class="list-group list-group-flush small">
                <li v-for="a in aulasDoDia(r.horario, diaMovel)" :key="a.tempo" class="list-group-item d-flex gap-3">
                  <span class="hora">{{ a.inicio }}<br /><span class="text-body-secondary">{{ a.fim }}</span></span>
                  <span><strong>{{ a.disciplina.nome }}</strong><br /><span class="text-body-secondary">{{ a.professor.nome }}<template v-if="a.sala"> · {{ a.sala }}</template></span></span>
                </li>
              </ul>
            </section>
            <!-- Ecrãs maiores: a semana inteira -->
            <section class="card shadow-sm d-none d-md-block" aria-labelledby="t-horario">
              <div class="card-header"><h3 id="t-horario" class="h6 mb-0">Horário da turma</h3></div>
              <GrelhaHorario :tempos="r.horario.tempos" :aulas="r.horario.aulas" />
            </section>
          </div>

          <!-- ============================================================ Propinas -->
          <div v-if="activo === 'propinas' && r.financas" id="painel-propinas" class="row g-3" role="tabpanel" aria-labelledby="sep-propinas">
            <section class="col-lg-7" aria-labelledby="t-propinas">
              <div class="card shadow-sm">
                <div class="card-header d-flex flex-wrap justify-content-between gap-2">
                  <h3 id="t-propinas" class="h6 mb-0">Propinas e pagamentos</h3>
                  <span class="small">Em atraso: <strong :class="{ 'text-danger': r.financas.totais.emAtraso > 0 }">{{ kz(r.financas.totais.emAtraso) }}</strong></span>
                </div>
                <ul class="list-group list-group-flush">
                  <li v-for="c in propinas.atraso" :key="c.id" class="list-group-item d-flex justify-content-between gap-2 propina-atraso">
                    <span><strong>{{ c.descricao }}</strong><br /><span class="small">Venceu a {{ fData(c.vencimento) }}<template v-if="c.multaPrevista"> · multa {{ kz(c.multaPrevista) }}</template></span></span>
                    <span class="text-danger fw-semibold text-nowrap">{{ kz(c.valor) }}</span>
                  </li>
                  <li v-if="propinas.proxima" class="list-group-item d-flex justify-content-between gap-2">
                    <span><span class="badge text-bg-light border me-1">próxima</span><strong>{{ propinas.proxima.descricao }}</strong>
                      <br /><span class="small text-body-secondary">Vence a {{ fData(propinas.proxima.vencimento) }}</span></span>
                    <span class="fw-semibold text-nowrap">{{ kz(propinas.proxima.valor) }}</span>
                  </li>
                  <template v-if="verFuturas">
                    <li v-for="c in propinas.futuras" :key="c.id" class="list-group-item d-flex justify-content-between gap-2 small text-body-secondary">
                      <span>{{ c.descricao }} · vence a {{ fData(c.vencimento) }}</span><span class="text-nowrap">{{ kz(c.valor) }}</span>
                    </li>
                  </template>
                  <li v-if="propinas.futuras.length" class="list-group-item">
                    <button type="button" class="btn btn-sm btn-link p-0" @click="verFuturas = !verFuturas">
                      {{ verFuturas ? 'Esconder as seguintes' : `Ver as seguintes (${propinas.futuras.length})` }}</button>
                  </li>
                  <li v-if="!propinas.atraso.length && !propinas.proxima" class="list-group-item text-success">Tudo pago. Obrigado!</li>
                </ul>
              </div>
              <div v-if="r.financas.pagamentos.length" class="card shadow-sm mt-3">
                <div class="card-header"><h3 class="h6 mb-0">Recibos</h3></div>
                <ul class="list-group list-group-flush">
                  <li v-for="p in r.financas.pagamentos" :key="p.id" class="list-group-item d-flex justify-content-between align-items-center gap-2 small">
                    <span><strong>N.º {{ p.numeroTexto }}</strong> · {{ fData(p.dataPagamento) }} · {{ kz(p.valorTotal) }}<br />{{ p.itens.map((i) => i.descricao).join(', ') }}</span>
                    <button type="button" class="btn btn-sm btn-outline-primary" :aria-label="`Recibo n.º ${p.numeroTexto} em PDF`" @click="recibo(p)">PDF</button>
                  </li>
                </ul>
              </div>
            </section>
            <aside class="col-lg-5">
              <div class="card shadow-sm como-pagar">
                <div class="card-body">
                  <h3 class="h6">Como pagar</h3>
                  <p class="small mb-2" style="white-space: pre-line">{{ r.escola?.instrucoesPagamento ?? (ehAluno ? 'Os pagamentos fazem-se na secretaria da escola. Guarda sempre o recibo.' : 'Os pagamentos fazem-se na secretaria da escola. Guarde sempre o recibo.') }}</p>
                  <p v-if="r.escola?.horarioAtendimento" class="small mb-0"><strong>Atendimento:</strong> {{ r.escola.horarioAtendimento }}</p>
                  <p class="small text-body-secondary mt-2 mb-0">{{ ehAluno ? 'Depois de pagares, o recibo aparece aqui.' : 'Depois de pagar, o recibo aparece aqui e recebe um aviso.' }}</p>
                </div>
              </div>
            </aside>
          </div>

          <!-- ============================================================ Escola -->
          <div v-if="activo === 'escola'" id="painel-escola" role="tabpanel" aria-labelledby="sep-escola">
            <section class="card shadow-sm" aria-labelledby="t-escola">
              <div class="card-header"><h3 id="t-escola" class="h6 mb-0">{{ r.escola?.nome ?? 'Escola' }}</h3></div>
              <ul class="list-group list-group-flush contactos">
                <li v-if="r.escola?.telefone" class="list-group-item">
                  <span class="rotulo">Telefone</span><a :href="`tel:${r.escola.telefone.replace(/\s/g, '')}`">{{ r.escola.telefone }}</a>
                </li>
                <li v-if="r.escola?.emailContacto" class="list-group-item">
                  <span class="rotulo">Email</span><a :href="`mailto:${r.escola.emailContacto}`">{{ r.escola.emailContacto }}</a>
                </li>
                <li v-if="r.escola?.morada" class="list-group-item"><span class="rotulo">Morada</span>{{ r.escola.morada }}</li>
                <li v-if="r.escola?.horarioAtendimento" class="list-group-item"><span class="rotulo">Atendimento</span>{{ r.escola.horarioAtendimento }}</li>
                <li class="list-group-item">
                  <span class="rotulo">{{ ehAluno ? 'O meu director de turma' : 'Director(a) de turma' }}</span>{{ r.matricula.directorTurma ?? 'Ainda não definido' }}
                  <span class="d-block small text-body-secondary">{{ ehAluno ? 'Fala com o teu director de turma para justificar faltas ou falar sobre as tuas notas.'
                    : `Para justificar faltas e falar sobre o aproveitamento de ${primeiroNome(r.aluno.nome)}.` }}</span>
                </li>
                <li v-if="!r.escola?.telefone && !r.escola?.emailContacto && !r.escola?.morada" class="list-group-item small text-body-secondary">
                  A escola ainda não registou os contactos no PJschool.
                </li>
              </ul>
            </section>
            <div class="mt-3"><BloqueioAparelho /></div>
          </div>
        </template>
      </template>
    </EstadoPedido>
  </EstadoPedido>
</template>

<style scoped>
.avatar {
  display: inline-flex; align-items: center; justify-content: center; flex: none; width: 2rem; height: 2rem; border-radius: 50%;
  background: var(--ge-azul); color: #fff; font-weight: 700; font-size: 0.8rem;
}
.avatar.grande { width: 3.25rem; height: 3.25rem; font-size: 1.1rem; }
.educandos { display: flex; gap: 0.5rem; overflow-x: auto; scrollbar-width: none; }
.educando {
  display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.35rem 0.9rem 0.35rem 0.35rem; border-radius: 2rem;
  border: 1px solid var(--ge-borda); background: var(--bs-body-bg); white-space: nowrap; font-weight: 500;
}
.educando.activo { border-color: var(--ge-azul); background: #eef3fa; box-shadow: inset 0 0 0 1px var(--ge-azul); }
.educando:not(.activo) .avatar { background: #c9d5e8; color: var(--ge-azul); }
.min-w-0 { min-width: 0; }
.portal-separadores { flex-wrap: nowrap; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
.portal-separadores .nav-link { white-space: nowrap; display: inline-flex; align-items: center; gap: 0.35rem; }
.ponto-alerta { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: var(--bs-danger); }
.indicador {
  display: flex; flex-direction: column; align-items: flex-start; width: 100%; height: 100%; padding: 0.85rem 1rem; text-align: left;
  border: 1px solid var(--ge-borda); border-radius: 0.9rem; background: var(--bs-body-bg); transition: border-color 0.15s, transform 0.12s;
}
.indicador:hover, .indicador:focus-visible { border-color: var(--ge-azul); transform: translateY(-1px); }
.indicador .rotulo { font-size: 0.8rem; color: var(--bs-secondary-color); }
.indicador .valor { font-family: 'Plus Jakarta Sans', sans-serif; font-size: 1.5rem; font-weight: 800; color: var(--ge-azul); line-height: 1.3; }
.indicador .detalhe { font-size: 0.78rem; color: var(--bs-secondary-color); }
.hora { min-width: 2.75rem; font-variant-numeric: tabular-nums; font-weight: 600; color: var(--ge-azul); }
.mes { padding: 0.4rem 1rem; background: var(--bs-tertiary-bg); font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--bs-secondary-color); }
.data-falta { display: inline-block; min-width: 2.75rem; font-weight: 600; font-variant-numeric: tabular-nums; }
.propina-atraso { background: #fff5f5; }
.como-pagar { background: #f3f7fc; }
.contactos .rotulo { display: block; font-size: 0.75rem; color: var(--bs-secondary-color); }
.tabela-notas tfoot td { border-top: 2px solid var(--ge-borda); }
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
@media (max-width: 575.98px) {
  /* Os seis separadores cabem na largura do telemóvel */
  .portal-separadores .nav-item { flex: 1 1 auto; }
  .portal-separadores .nav-link { width: 100%; justify-content: center; padding-inline: 0.3rem; font-size: 0.8rem; }
  .indicador { padding: 0.7rem 0.8rem; }
  .indicador .valor { font-size: 1.25rem; }
}
</style>
