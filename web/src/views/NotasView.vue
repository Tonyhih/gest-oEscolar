<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { anosLectivos } from '@/api/recursos/estrutura.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { notas, pautas } from '@/api/recursos/notas.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useGrelhaNotas, textoDaNota as txt } from '@/composables/useGrelhaNotas.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { lerNota, nota1, notaInteira } from '@/util/formatar.js';
import { classificacaoFinal, mediaAnual as mediaDoAno } from '@/util/avaliacao.js';
import { nomeClassificacao } from '@/util/mapaGeral.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import RegistosPorEnviar from '@/components/RegistosPorEnviar.vue';
import { contarFila } from '@/offline/fila.js';
import { notasPorEnviar } from '@/offline/porEnviar.js';
import IconeMenu from '@/components/IconeMenu.vue';
import MiniPautaExcel from '@/components/MiniPautaExcel.vue';
import { aplicarMiniPauta, nomeModelo } from '@/util/miniPautaExcel.js';
import { CONFLITO_VERSAO, versaoDaGrelha } from '@/util/versaoGrelha.js';

const props = defineProps({ id: { type: String, required: true }, disciplina: { type: String, required: true } });
const auth = useAutenticacao();
const accao = useAccao();

const turma = usePedido(() => recursoTurmas.obter(props.id));
const atribuicoes = usePedido(() => recursoTurmas.atribuicoes(props.id), { inicial: [] });
const anos = usePedido(() => anosLectivos.listar(), { inicial: [] });
const t = computed(() => turma.dados.value);
const atribuicao = computed(() => atribuicoes.dados.value.find((a) => a.disciplina === props.disciplina));
// Disciplina ainda sem professor: a sigla vem da ligação (acesso mestre ou a lista de disciplinas)
const route = useRoute();
const router = useRouter();
const sigla = computed(() => atribuicao.value?.sigla ?? route.query.sigla ?? 'disciplina');
const AC = [0, 1, 2, 3, 4];
// Regras da classe, vindas da API (avaliacao.grelhas, do regime de avaliação): as provas do trimestre (NPP e NPT,
// ou CP1 e CP2 no técnico), se só há MAC (3.º trimestre das classes de exame do geral) e se há PF
const tecnico = computed(() => Boolean(t.value?.avaliacao.tecnico));
const grelhaDoTrimestre = computed(() => t.value?.avaliacao.grelhas?.find((g) => g.trimestre === trimestre.value));
const PROVAS = computed(() => (grelhaDoTrimestre.value?.colunas ?? []).filter((c) => c.campo === 'npp' || c.campo === 'npt'));
const semProvas = computed(() => Boolean(grelhaDoTrimestre.value?.soMac));
const mediaAnual = computed(() => t.value?.avaliacao.nomeMedia ?? 'MFD');
const classeDeExame = computed(() => Boolean(t.value?.avaliacao.classeDeExame));
/** Nome da classificação final, só no 3.º trimestre: CF (MF no técnico sem exame). */
const nomeFinal = computed(() => (trimestre.value !== 3 ? '' : classeDeExame.value ? 'CF' : nomeClassificacao(mediaAnual.value)));

// O trimestre vem do endereço ao mudar de disciplina, para continuar no mesmo
const trimestre = ref([1, 2, 3].includes(Number(route.query.trimestre)) ? Number(route.query.trimestre) : 1);
const linhas = ref([]);
/** A média do ano e a CF devolvidas ao gravar a prova final, por matrícula. */
const resultadosExame = ref({});
/** A última alteração da grelha que esta página conhece (conflito de versão, F0.10). */
const versao = ref(null);
const grelha = usePedido(async () => {
  const servidor = await notas.grelha(props.id, props.disciplina, trimestre.value);
  // As notas gravadas sem internet que ainda estão no telemóvel ficam por cima das do servidor
  const r = notasPorEnviar(await contarFila().catch(() => []), props.id, props.disciplina, trimestre.value, servidor).linhas;
  // Os campos são texto para aceitar a vírgula decimal ("12,5")
  linhas.value = r.map((l) => ({ ...l, ed: { ac: l.ac.map(txt), npp: txt(l.npp), npt: txt(l.npt), exame: txt(l.exame) } }));
  // A versão que esta grelha conhece: se outra pessoa gravar depois, o servidor recusa e a pessoa escolhe (F0.10)
  versao.value = versaoDaGrelha(servidor);
  resultadosExame.value = {}; // a grelha já traz a média do ano e a CF gravadas
  return r;
}, { inicial: [] });
watch(trimestre, () => grelha.executar());
// Outra disciplina ou turma no endereço: volta a pedir tudo (o ecrã também é refeito pelo RouterView)
watch(() => [props.id, props.disciplina].join(), () => { turma.executar(); atribuicoes.executar(); grelha.executar(); });

const estadoTrimestre = computed(() => {
  const ano = anos.dados.value.find((a) => a.id === t.value?.anoLectivoId);
  return ano?.trimestres.find((x) => x.numero === trimestre.value);
});
// Escala, estado do trimestre, validação das células e MAC/MT previstos: as regras partilhadas da grelha (F5.5)
const { escala, minima, pesos, publicada, abertoNaTurma, erroCelula, negativa, macAntigo, macPrevisto, mtPrevista } = useGrelhaNotas({
  avaliacao: () => t.value?.avaliacao,
  linhas,
  estadoTrimestre,
  podeEditar: () => podeEditar.value,
  soMac: semProvas,
  campos: { acs: (l) => l.ed.ac, npp: (l) => l.ed.npp, npt: (l) => l.ed.npt },
});
/**
 * A classificação final de um aluno no 3.º trimestre: a gravada (com os votos do conselho) ou, com uma MT por gravar,
 * a prevista com as notas que estão na grelha.
 */
function finalPrevista(l) {
  const mt = mtPrevista(l);
  if (mt === l.mt || (mt !== null && l.mt !== null && Math.abs(mt - l.mt) < 1e-6)) return resultadosExame.value[l.matricula]?.notaFinal ?? l.notaFinal ?? null;
  return classificacaoFinal(mediaDoAno([l.mts?.[0], l.mts?.[1], mt]), { classeDeExame: classeDeExame.value, pf: l.exame });
}
const ehProfessorDaDisciplina = computed(() => auth.perfil === 'professor' && atribuicao.value?.professor === auth.utilizador.professorId);
// Acesso mestre: o director altera qualquer grelha; com o trimestre fechado ou publicado, com justificação.
// O director de turma tem-no só nesta turma e no dia do conselho de notas, se a direcção pedagógica o libertou (diz a API)
const mestreConselho = computed(() => !auth.mestre && Boolean(t.value?.acessoMestreConselho));
const mestre = computed(() => auth.mestre || mestreConselho.value);
const bloqueado = computed(() => publicada.value || !abertoNaTurma.value);
const podeEditar = computed(() => mestre.value || (ehProfessorDaDisciplina.value && !bloqueado.value));
const precisaJustificacao = computed(() => mestre.value && bloqueado.value);
const justificacao = ref('');
watch(mestreConselho, (activo) => { if (activo && !justificacao.value) justificacao.value = 'Decisão do conselho de notas'; }, { immediate: true });
const justificacaoValida = computed(() => justificacao.value.trim().length >= 10);
const motivoSoLeitura = computed(() => {
  if (mestre.value) return '';
  if (!ehProfessorDaDisciplina.value && auth.dirige?.(props.id)) {
    return 'Só para consulta. Pode alterar as notas da turma no dia do conselho, depois de a direcção pedagógica libertar o acesso.';
  }
  if (!ehProfessorDaDisciplina.value) return 'Só o professor desta disciplina lança as notas.';
  if (publicada.value) return 'As notas deste trimestre já foram publicadas. As correcções são feitas pelo director.';
  if (!abertoNaTurma.value) return 'Este trimestre está fechado para lançamento.';
  return '';
});


const temErros = computed(() => linhas.value.some((l) => [...l.ed.ac, l.ed.npp, l.ed.npt].some(erroCelula)));
const podeCorrigir = computed(() => auth.pedagogica && publicada.value && !mestre.value);
/** Parâmetros do pedido: o trimestre e, no acesso mestre, a justificação (fica na auditoria). */
const query = (extra = {}) => ({ ...extra, justificacao: mestre.value && justificacao.value.trim() ? justificacao.value.trim() : undefined });

/** Com porCima, grava sem a versão (depois de a pessoa escolher «Gravar por cima» num conflito de versão). */
async function gravar({ porCima = false } = {}) {
  // Grava a grelha toda de uma vez: as AC, a NPP e a NPT de cada aluno com alguma nota
  const corpo = linhas.value
    .filter((l) => l.ed.ac.some((a) => a !== '') || l.ed.npp !== '' || l.ed.npt !== '' || l.id)
    .map((l) => ({ matricula: l.matricula, ac: l.ed.ac.map(lerNota),
                   npp: semProvas.value ? null : lerNota(l.ed.npp), npt: semProvas.value ? null : lerNota(l.ed.npt) }));
  if (!corpo.length) return;
  const r = await accao.correr(() => notas.gravarGrelha(props.id, props.disciplina, corpo,
    query({ trimestre: trimestre.value, versao: versao.value && porCima !== true ? versao.value : undefined })),
    mestreConselho.value ? 'Notas gravadas no conselho e registadas na auditoria, que o professor da disciplina também vê.'
      : mestre.value ? 'Notas gravadas pelo acesso mestre e registadas na auditoria.' : 'Notas gravadas.');
  if (r) grelha.executar();
}

// ---------------------------------------------------------------- Exame (classes de exame)
const podeExame = computed(() => t.value?.avaliacao.classeDeExame && (ehProfessorDaDisciplina.value || auth.perfil === 'secretaria' || mestre.value));
async function gravarExames() {
  const corpo = linhas.value.filter((l) => l.ed.exame !== '').map((l) => ({ matricula: l.matricula, exame: lerNota(l.ed.exame) }));
  const r = await accao.correr(() => notas.gravarExames(props.id, props.disciplina, corpo, query()), 'Notas de exame gravadas.');
  if (r) resultadosExame.value = Object.fromEntries(r.map((x) => [x.matricula, x]));
}

const miniPauta = () => accao.correr(() => notas.miniPautaPdf(props.id, props.disciplina,
  `mini-pauta-${sigla.value}-${trimestre.value}-trimestre.pdf`, trimestre.value));
const miniPautaFinal = () => accao.correr(() => notas.miniPautaFinalPdf(props.id, props.disciplina, `mini-pauta-final-${sigla.value}.pdf`));

// ---------------------------------------------------------------- Mini-pauta em Excel
// A mesma de «Lançar notas»: também para o director no acesso mestre. As notas carregadas ficam na grelha por gravar.
const exameNoTrimestre = computed(() => Boolean(grelhaDoTrimestre.value?.fimDoAno));
const colunasExcel = computed(() => [
  ...AC.map((k) => ({ nome: `AV${k + 1}`, campo: `ac${k + 1}`, titulo: `Avaliação contínua ${k + 1}` })),
  ...(semProvas.value ? [] : PROVAS.value),
  ...(exameNoTrimestre.value ? [{ nome: 'PF', campo: 'exame', titulo: 'Prova final (exame)' }] : []),
]);
const celula = (l, campo) => (campo.startsWith('ac') ? l.ed.ac[Number(campo.slice(2)) - 1] : l.ed[campo]);
const editavelExcel = (k) => (colunasExcel.value[k]?.campo === 'exame' ? Boolean(podeExame.value) : podeEditar.value);
const nomeDisciplina = computed(() => (typeof route.query.nome === 'string' ? route.query.nome : ''));
const anoLectivo = computed(() => anos.dados.value.find((a) => a.id === t.value?.anoLectivoId)?.designacao ?? '');
const dadosModelo = () => ({
  escola: auth.utilizador?.escola?.nome, turma: t.value?.designacao, disciplina: nomeDisciplina.value || sigla.value,
  trimestre: trimestre.value, anoLectivo: anoLectivo.value,
  professor: atribuicao.value?.professorNome ?? (auth.perfil === 'professor' ? auth.utilizador?.nome : ''),
  colunas: colunasExcel.value, linhas: linhas.value.map((l) => ({ ...l, ed: colunasExcel.value.map((c) => celula(l, c.campo)) })),
  escala: escala.value, minima: minima.value, pesos: pesos.value, soMac: semProvas.value, tecnico: tecnico.value,
  classeDeExame: classeDeExame.value,
});
const aplicarExcel = (dados) => aplicarMiniPauta(dados, linhas.value, colunasExcel.value, editavelExcel, {
  ler: (l, k) => celula(l, colunasExcel.value[k].campo),
  escrever: (l, k, v) => {
    const campo = colunasExcel.value[k].campo;
    if (campo.startsWith('ac')) l.ed.ac[Number(campo.slice(2)) - 1] = v; else l.ed[campo] = v;
  },
});
const podeCarregarExcel = computed(() => podeEditar.value || (exameNoTrimestre.value && Boolean(podeExame.value)));
const aSeguirExcel = computed(() => {
  const gravar = podeEditar.value ? '«Gravar notas»' : '«Gravar exames»';
  const pf = podeEditar.value && exameNoTrimestre.value && podeExame.value ? ' (e «Gravar exames» para a PF)' : '';
  return precisaJustificacao.value ? `Reveja, escreva a justificação e carregue em ${gravar}${pf}.` : `Reveja e carregue em ${gravar}${pf}.`;
});

// ---------------------------------------------------------------- Correcção (director)
// ---------------------------------------------------------------- Mudar de disciplina e voltar
// O director vê todas as disciplinas do plano (também as que ainda não têm professor); o professor, as suas
// (todas, se for o director de turma); os outros perfis, as que têm professor
const planoDirector = usePedido(() => (mestre.value ? pautas.trimestral(props.id, 1).then((p) => p.disciplinas ?? []) : Promise.resolve([])),
  { inicial: [] });
watch(mestre, (activo) => { if (activo) planoDirector.executar(); });
const disciplinasTurma = computed(() => {
  if (mestre.value && planoDirector.dados.value.length) return planoDirector.dados.value.map((d) => ({ id: d.id, sigla: d.sigla, nome: d.nome }));
  const todas = atribuicoes.dados.value.map((a) => ({ id: a.disciplina, sigla: a.sigla, nome: '' }));
  if (auth.perfil === 'professor' && !auth.dirige(props.id)) {
    return todas.filter((d) => atribuicoes.dados.value.find((a) => a.disciplina === d.id)?.professor === auth.utilizador.professorId);
  }
  return todas;
});
function mudarDisciplina(id) {
  const d = disciplinasTurma.value.find((x) => x.id === id);
  if (!d || id === props.disciplina) return;
  // replace: o «Voltar» continua a levar para onde se veio, não para a disciplina anterior
  router.replace({ name: 'notas', params: { id: props.id, disciplina: id },
    query: { sigla: d.sigla, nome: d.nome || undefined, trimestre: trimestre.value } });
}
function voltar() {
  if (window.history.state?.back) router.back();
  else router.push({ name: 'turma', params: { id: props.id } });
}

const correcao = ref(null);
function abrirCorrecao(l) {
  correcao.value = { linha: l, campo: macAntigo(l) ? (semProvas.value ? 'mac' : 'npt') : 'ac1', valor: '', justificacao: '' };
}
async function corrigir() {
  const c = correcao.value;
  const r = await accao.correr(() => notas.corrigir(c.linha.id,
    { campo: c.campo, valor: lerNota(c.valor), justificacao: c.justificacao }), 'Nota corrigida e registada na auditoria.');
  if (r) { correcao.value = null; grelha.executar(); }
}
</script>

<template>
  <button type="button" class="btn btn-link btn-sm px-0 voltar" @click="voltar">&larr; Voltar</button>
  <EstadoPedido :carregando="turma.carregando.value" :erro="turma.erro.value" @repetir="turma.executar()">
    <template v-if="t">
      <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 my-2">
        <div>
          <h1 class="h4 mb-0">Notas de {{ sigla }}</h1>
          <span class="text-body-secondary small">{{ t.designacao }} · escala 0–{{ escala }} · aprovação ≥ {{ minima }}</span>
        </div>
        <!-- Mudar de disciplina sem sair da página (fica no mesmo trimestre) -->
        <div v-if="disciplinasTurma.length > 1" class="d-flex align-items-center gap-2">
          <label for="notas-disciplina" class="small text-nowrap">Disciplina</label>
          <select id="notas-disciplina" class="form-select form-select-sm w-auto" :value="disciplina" data-mudar-disciplina
                  @change="mudarDisciplina($event.target.value)">
            <option v-for="d in disciplinasTurma" :key="d.id" :value="d.id">{{ d.sigla }}<template v-if="d.nome"> · {{ d.nome }}</template></option>
          </select>
        </div>
        <div class="d-flex flex-wrap gap-2 align-items-center">
        <button type="button" class="btn btn-outline-secondary" :disabled="accao.ocupado.value" @click="miniPauta">Mini-pauta (PDF)</button>
        <button type="button" class="btn btn-outline-secondary" :disabled="accao.ocupado.value" title="Os três trimestres e a classificação final"
                @click="miniPautaFinal">Mini-pauta final (PDF)</button>
        <div class="btn-group" role="group" aria-label="Trimestre">
          <template v-for="n in [1, 2, 3]" :key="n">
            <input :id="`tri-${n}`" v-model="trimestre" type="radio" class="btn-check" name="trimestre" :value="n" />
            <label class="btn btn-outline-primary" :for="`tri-${n}`">{{ n }}.º<span class="d-none d-sm-inline"> trimestre</span><span class="d-sm-none"> T</span></label>
          </template>
        </div>
        </div>
      </div>

      <div v-if="mestre" class="alert alert-warning py-2 mestre-aviso" role="status">
        <div class="d-flex flex-wrap align-items-center gap-2">
          <IconeMenu nome="mestre" :tamanho="18" />
          <strong>Acesso mestre activo.</strong>
          <span v-if="mestreConselho" class="small">Está a alterar as notas como director de turma, no dia do conselho de notas<template
            v-if="atribuicao"> (professor: {{ atribuicao.professorNome }})</template>. As alterações ficam na auditoria.</span>
          <span v-else class="small">Está a alterar as notas como director<template v-if="atribuicao"> (professor: {{ atribuicao.professorNome }})</template>.
            As alterações ficam na auditoria.</span>
          <RouterLink v-if="mestreConselho" class="btn btn-sm btn-outline-dark ms-auto" :to="{ name: 'conselho', params: { id } }">Conselho de notas</RouterLink>
          <button v-else type="button" class="btn btn-sm btn-outline-dark ms-auto" @click="auth.definirMestre(false)">Desligar</button>
        </div>
        <div v-if="precisaJustificacao" class="mt-2">
          <label for="mestre-justificacao" class="form-label small fw-semibold mb-1">
            Justificação (obrigatória: o {{ trimestre }}.º trimestre está {{ publicada ? 'publicado' : 'fechado' }})
          </label>
          <input id="mestre-justificacao" v-model="justificacao" class="form-control form-control-sm" maxlength="500"
                 placeholder="Ex.: erro de transcrição da prova trimestral" :class="{ 'is-invalid': justificacao && !justificacaoValida }" />
          <div class="form-text">Mínimo de 10 caracteres.</div>
        </div>
      </div>
      <div v-else-if="motivoSoLeitura" class="alert alert-secondary py-2 small" role="status">
        {{ motivoSoLeitura }}
        <template v-if="auth.perfil === 'director'">
          Para alterar, use o <RouterLink :to="{ name: 'mestre' }">acesso mestre</RouterLink>.
        </template>
      </div>
      <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
      <RegistosPorEnviar :caminhos="[`/turmas/${id}/disciplinas/${disciplina}`]" />
      <!-- Conflito de versão (F0.10): outra pessoa gravou estas notas depois de a página as abrir -->
      <div v-if="accao.erro.value?.codigo === CONFLITO_VERSAO" class="d-flex flex-wrap gap-2 mb-3" data-conflito-versao>
        <button type="button" class="btn btn-sm btn-primary" @click="accao.erro.value = null; grelha.executar()">Recarregar (perde o que não gravou)</button>
        <button type="button" class="btn btn-sm btn-outline-danger" @click="gravar({ porCima: true })">Gravar por cima</button>
      </div>

      <EstadoPedido :carregando="grelha.carregando.value" :erro="grelha.erro.value" :vazio="linhas.length === 0"
                    texto-vazio="A turma não tem alunos." @repetir="grelha.executar()">
        <MiniPautaExcel :modelo="dadosModelo" :nome-ficheiro="nomeModelo(sigla, t.designacao, trimestre)"
                        :conferir="{ disciplina: nomeDisciplina, sigla, turma: t.designacao, trimestre }"
                        :pode-carregar="podeCarregarExcel" :aplicar="aplicarExcel" :a-seguir="aSeguirExcel" :chave="String(trimestre)" />
        <!-- Uma só grelha por trimestre: as 5 avaliações contínuas (que dão o MAC), as provas do professor
             e trimestral, e a média trimestral -->
        <form class="card shadow-sm" @submit.prevent="gravar">
          <div id="grelha-notas" class="table-responsive">
            <table class="table table-sm table-hover mb-0 grelha-notas grelha-completa">
              <caption class="visually-hidden">Notas do {{ trimestre }}.º trimestre: avaliação contínua, provas e média trimestral</caption>
              <thead>
                <tr class="grupos">
                  <th scope="col" rowspan="2" class="nome">Aluno</th>
                  <th scope="colgroup" colspan="6" class="grupo">Avaliação contínua</th>
                  <th v-if="!semProvas" scope="colgroup" colspan="2" class="grupo">Provas</th>
                  <th scope="col" rowspan="2" class="mt" title="Média trimestral">MT</th>
                  <th v-if="nomeFinal" scope="col" rowspan="2" class="mt" title="Classificação final, arredondada à unidade">{{ nomeFinal }}</th>
                  <th v-if="podeCorrigir" scope="col" rowspan="2"><span class="visually-hidden">Corrigir</span></th>
                </tr>
                <tr>
                  <th v-for="k in AC" :key="k" scope="col" :title="`Avaliação contínua ${k + 1}, peso ${pesos[k]}%`">
                    AV{{ k + 1 }} <span class="fw-normal">{{ pesos[k] }}%</span></th>
                  <th scope="col" class="mac" title="Média ponderada das avaliações contínuas">MAC</th>
                  <template v-if="!semProvas"><th v-for="p in PROVAS" :key="p.campo" scope="col" :title="p.titulo">{{ p.nome }}</th></template>
                </tr>
              </thead>
              <tbody>
                <tr v-for="l in linhas" :key="l.matricula">
                  <td class="nome">{{ l.aluno.nome }}</td>
                  <td v-for="k in AC" :key="k">
                    <input v-if="podeEditar" v-model="l.ed.ac[k]" class="form-control form-control-sm" :class="{ 'is-invalid': erroCelula(l.ed.ac[k]) }"
                           inputmode="decimal" :aria-label="`AV${k + 1} de ${l.aluno.nome}`" :title="erroCelula(l.ed.ac[k])" />
                    <span v-else>{{ nota1(l.ac[k]) }}</span>
                  </td>
                  <td class="mac">
                    <strong :class="{ negativa: negativa(macPrevisto(l)) }">{{ nota1(macPrevisto(l)) }}</strong>
                    <span v-if="macAntigo(l) && macPrevisto(l) === l.mac" class="text-body-secondary small ms-1"
                          title="MAC lançado antes das avaliações contínuas. Ao lançar AV neste trimestre, passa a ser calculado.">(antigo)</span>
                  </td>
                  <template v-if="!semProvas">
                    <td v-for="p in PROVAS" :key="p.campo">
                      <input v-if="podeEditar" v-model="l.ed[p.campo]" class="form-control form-control-sm" :class="{ 'is-invalid': erroCelula(l.ed[p.campo]) }"
                             inputmode="decimal" :aria-label="`${p.nome} de ${l.aluno.nome}`" :title="erroCelula(l.ed[p.campo])" />
                      <span v-else :class="{ negativa: negativa(l[p.campo]) }">{{ nota1(l[p.campo]) }}</span>
                    </td>
                  </template>
                  <td class="mt"><strong :class="{ negativa: negativa(mtPrevista(l)) }">{{ nota1(mtPrevista(l)) }}</strong></td>
                  <td v-if="nomeFinal" class="mt" data-coluna="cf"><strong :class="{ negativa: negativa(finalPrevista(l)) }">{{ notaInteira(finalPrevista(l)) }}</strong></td>
                  <td v-if="podeCorrigir">
                    <button v-if="l.id" type="button" class="btn btn-sm btn-outline-secondary" @click="abrirCorrecao(l)">Corrigir</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="card-footer d-flex flex-wrap gap-2 align-items-center">
            <button v-if="podeEditar" type="submit" class="btn btn-primary"
                    :disabled="accao.ocupado.value || temErros || (precisaJustificacao && !justificacaoValida)">Gravar notas</button>
          </div>
        </form>

        <form v-if="correcao" class="card card-body shadow-sm mt-3" @submit.prevent="corrigir">
          <h2 class="h6">Corrigir nota de {{ correcao.linha.aluno.nome }} ({{ trimestre }}.º trimestre)</h2>
          <div class="row g-2">
            <div class="col-4 col-md-2"><label class="form-label small" for="co-campo">Campo</label>
              <select id="co-campo" v-model="correcao.campo" class="form-select form-select-sm">
                <option v-for="k in AC" :key="k" :value="`ac${k + 1}`">AV{{ k + 1 }}</option>
                <option v-if="macAntigo(correcao.linha)" value="mac">MAC</option>
                <template v-if="!semProvas"><option v-for="p in PROVAS" :key="p.campo" :value="p.campo">{{ p.nome }}</option></template>
                <option v-if="t.avaliacao.classeDeExame" value="exame">PF (exame)</option>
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
          <div class="card-header">Prova final (PF)</div>
          <div class="table-responsive">
            <table class="table table-sm mb-0 grelha-notas">
              <thead><tr><th>Aluno</th><th>PF</th><th>{{ mediaAnual }}</th><th title="Arredondada à unidade">CF</th></tr></thead>
              <tbody>
                <tr v-for="l in linhas" :key="l.matricula">
                  <td class="nome">{{ l.aluno.nome }}</td>
                  <td><input v-model="l.ed.exame" class="form-control form-control-sm" :class="{ 'is-invalid': erroCelula(l.ed.exame) }"
                             inputmode="decimal" :aria-label="`Prova final de ${l.aluno.nome}`" /></td>
                  <td>{{ nota1(resultadosExame[l.matricula]?.mfd ?? l.cap) }}</td>
                  <!-- CF arredondada à unidade (é a nota final da disciplina) -->
                  <td><strong :class="{ negativa: negativa(resultadosExame[l.matricula]?.notaFinal ?? l.notaFinal) }">{{ notaInteira(resultadosExame[l.matricula]?.notaFinal ?? l.notaFinal) }}</strong></td>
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

<style scoped>
/* Cabeçalho em dois níveis: grupos (Avaliação contínua, Provas) e colunas */
.grelha-completa thead .grupo { text-align: center; border-bottom: 2px solid var(--bs-primary-border-subtle); }
.grelha-completa .mac { background: var(--bs-primary-bg-subtle); }
.grelha-completa thead .mac { color: var(--bs-primary-text-emphasis); }
.grelha-completa td.mt, .grelha-completa thead .mt { border-left: 2px solid var(--ge-borda); }
.grelha-completa thead .mt { vertical-align: bottom; }
/* No telemóvel a grelha desliza para o lado e o nome do aluno fica fixo à esquerda */
.grelha-completa .nome { position: sticky; left: 0; z-index: 1; background: var(--bs-body-bg); }
.grelha-completa thead .nome { background: var(--ge-cabecalho-tabela); z-index: 2; vertical-align: bottom; }
</style>
