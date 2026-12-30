<script setup>
import { vigiarPorGravar } from '@/offline/estado.js';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { anosLectivos } from '@/api/recursos/estrutura.js';
import { professores as recursoProfessores } from '@/api/recursos/academico.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { notas } from '@/api/recursos/notas.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useGrelhaNotas, textoDaNota as txt } from '@/composables/useGrelhaNotas.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { aplicarRascunho, apagarRascunho, chaveRascunho, guardarRascunho, lerColagem, lerRascunho } from '@/util/rascunhoNotas.js';
import { lerNota, nota1, notaInteira } from '@/util/formatar.js';
import { primeiroEUltimoNome } from '@/util/disciplinas.js';
import { classificacaoFinal, mediaAnual } from '@/util/avaliacao.js';
import { nomeClassificacao } from '@/util/mapaGeral.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import DatasProvas from '@/components/DatasProvas.vue';
import MiniPautaExcel from '@/components/MiniPautaExcel.vue';
import { aplicarMiniPauta, nomeModelo } from '@/util/miniPautaExcel.js';
import FiltroRecolhivel from '@/components/FiltroRecolhivel.vue';
import { useTelemovel } from '@/composables/useEcra.js';
import '@/estilos/mini-pauta.css';
import { CONFLITO_VERSAO, versaoDaGrelha } from '@/util/versaoGrelha.js';

// Lançar notas: o professor escolhe classe, turma, disciplina e trimestre no filtro e preenche a grelha.
// Enter ou ↓ passa ao aluno seguinte na mesma coluna; ↑ volta ao anterior; Tab passa à nota seguinte; Ctrl+S grava.
// No telemóvel, um cartão por aluno: Enter passa à nota seguinte do mesmo aluno e, no fim, ao aluno seguinte.
// O que ainda não foi gravado fica guardado neste aparelho e é enviado quando a rede voltar.
// Colar uma coluna (ou várias, de uma folha de cálculo) preenche os alunos seguintes.
// A mini-pauta em Excel: descarregar o modelo (já com as notas) e carregá-lo preenchido, para rever e gravar.
const route = useRoute();
const auth = useAutenticacao();
const router = useRouter();
const accao = useAccao();
const telemovel = useTelemovel();

// ---------------------------------------------------------------- Filtro
const area = usePedido(() => recursoProfessores.eu());
const anos = usePedido(() => anosLectivos.listar(), { inicial: [] });
/** Turmas com grelha de notas onde o professor lecciona. */
const turmas = computed(() => (area.dados.value?.turmas ?? []).filter((t) => t.avaliacao === 'numerica' && t.disciplinas.length));
const classes = computed(() => {
  const mapa = new Map(turmas.value.map((t) => [t.classe?.codigo, t.classe]));
  return [...mapa.values()].filter(Boolean).sort((a, b) => a.ordem - b.ordem);
});

const sel = ref({ classe: '', turma: '', disciplina: '', trimestre: 0 });
const turmasDaClasse = computed(() => turmas.value.filter((t) => t.classe?.codigo === sel.value.classe));
const turma = computed(() => turmas.value.find((t) => t.id === sel.value.turma));
const disciplina = computed(() => turma.value?.disciplinas.find((d) => d.id === sel.value.disciplina));
/** O que está escolhido, numa linha (filtro recolhido). */
const resumoFiltro = computed(() => [turma.value?.designacao, disciplina.value?.nome, sel.value.trimestre ? `${sel.value.trimestre}.º trimestre` : '']
  .filter(Boolean).join(' · '));

const detalhe = usePedido(() => (sel.value.turma ? recursoTurmas.obter(sel.value.turma) : null), { imediato: false });
const av = computed(() => detalhe.dados.value?.avaliacao);
const trimestres = computed(() => {
  const ano = anos.dados.value.find((a) => a.id === detalhe.dados.value?.anoLectivoId) ?? anos.dados.value.find((a) => a.activo);
  return ano?.trimestres ?? [1, 2, 3].map((numero) => ({ numero, aberto: false }));
});
const estadoTrimestre = computed(() => trimestres.value.find((x) => x.numero === sel.value.trimestre));

// ---------------------------------------------------------------- Regras da classe
// As colunas de cada trimestre vêm da API (avaliacao.grelhas, do regime de avaliação da classe), com soMac
// (3.º trimestre das classes de exame do geral: só AC e MT = MAC) e fimDoAno (CAP, PF e CF).
/** As colunas da grelha aberta (fixadas ao carregar, para ficarem certas com as notas em edição). */
const COLUNAS = ref([]);
/** A última alteração da grelha que esta página conhece (conflito de versão, F0.10). */
const versao = ref(null);
const fimDoAno = ref(false);
const soMac = ref(false);
/** 3.º trimestre das classes sem exame: a classificação final (CF; MF no técnico) sai logo a seguir à MT. */
const finalSemExame = ref(false);
function colunasDe(a, trimestre) {
  const g = a?.grelhas?.find((x) => x.trimestre === Number(trimestre));
  soMac.value = Boolean(g?.soMac);
  fimDoAno.value = Boolean(g?.fimDoAno);
  finalSemExame.value = Number(trimestre) === 3 && Boolean(g) && !fimDoAno.value;
  return g?.colunas ?? [];
}
/** Índice da coluna da PF (ou -1) e das colunas das notas do trimestre (AC e provas). */
const iPF = computed(() => COLUNAS.value.findIndex((c) => c.campo === 'exame'));
const colunasNota = computed(() => COLUNAS.value.filter((c) => c.campo !== 'exame'));
/** Valor gravado de uma coluna. */
const valorDe = (l, campo) => (campo.startsWith('ac') ? l.ac[Number(campo.slice(2)) - 1] : l[campo]);
/** Cor por função: as provas (NPP, NPT, CP1, CP2, PF) em amarelo-claro; as avaliações contínuas em branco. */
const ehProva = (c) => ['npp', 'npt', 'exame'].includes(c.campo);

/** Primeira escolha: a da ligação (?turma=&disciplina=&trimestre=) ou a primeira turma e o trimestre aberto. */
watch([turmas, anos.carregando], () => {
  if (sel.value.turma || !turmas.value.length || anos.carregando.value) return;
  const t = turmas.value.find((x) => x.id === route.query.turma) ?? turmas.value[0];
  const d = t.disciplinas.find((x) => x.id === route.query.disciplina) ?? t.disciplinas[0];
  const aberto = anos.dados.value.find((a) => a.activo)?.trimestres.find((x) => x.aberto)?.numero;
  sel.value = { classe: t.classe?.codigo, turma: t.id, disciplina: d.id, trimestre: Number(route.query.trimestre) || aberto || 1 };
}, { immediate: true });

/** Muda um campo do filtro; com notas por gravar, pede confirmação antes. */
function mudar(campo, valor, evento) {
  if (porGravar.value && !confirm('As notas por gravar ficam guardadas neste aparelho. Mudar na mesma?')) {
    evento.target.value = sel.value[campo];
    return;
  }
  const s = { ...sel.value, [campo]: campo === 'trimestre' ? Number(valor) : valor };
  if (campo === 'classe') s.turma = turmas.value.find((t) => t.classe?.codigo === valor)?.id ?? '';
  if (campo === 'classe' || campo === 'turma') {
    const ds = turmas.value.find((t) => t.id === s.turma)?.disciplinas ?? [];
    if (!ds.some((d) => d.id === s.disciplina)) s.disciplina = ds[0]?.id ?? '';
  }
  sel.value = s;
}

// ---------------------------------------------------------------- Grelha
const linhas = ref([]);
const chave = ref('');
const recuperadas = ref({ repostas: 0, ignoradas: 0 });
// Ao mudar os filtros depressa, uma resposta atrasada (de um filtro anterior) não substitui a grelha actual
let ultimoPedido = 0;
const grelha = usePedido(async () => {
  const { turma: t, disciplina: d, trimestre } = sel.value;
  const este = ++ultimoPedido;
  if (!t || !d) return [];
  // A configuração da classe decide as colunas: carrega-a antes da grelha
  if (detalhe.dados.value?.id !== t) await detalhe.executar();
  const r = await notas.grelha(t, d, trimestre);
  if (este !== ultimoPedido) return grelha.dados.value;
  COLUNAS.value = colunasDe(av.value, trimestre);
  // Os campos são texto para aceitar a vírgula decimal ("12,5")
  const novas = r.map((l) => {
    const ed = COLUNAS.value.map((c) => txt(valorDe(l, c.campo)));
    return { ...l, ed, original: ed.join('|') };
  });
  // Notas que ficaram por gravar neste aparelho (rede em baixo, página fechada...)
  chave.value = chaveRascunho(auth.utilizador?.id, t, d, trimestre);
  recuperadas.value = aplicarRascunho(lerRascunho(chave.value), novas);
  linhas.value = novas;
  // A versão que esta grelha conhece: se outra pessoa gravar depois, o servidor recusa e a pessoa escolhe (F0.10)
  versao.value = versaoDaGrelha(r);
  return r;
}, { inicial: [], imediato: false });

/** Guarda no aparelho as linhas por gravar da grelha aberta. */
function guardarNoAparelho() {
  if (!chave.value) return;
  const alteradasAgora = Object.fromEntries(linhas.value.filter((l) => l.ed.join('|') !== l.original)
    .map((l) => [l.matricula, { original: l.original, ed: l.ed }]));
  guardarRascunho(chave.value, alteradasAgora, {
    turmaId: sel.value.turma, turma: turma.value?.designacao, disciplinaId: sel.value.disciplina,
    disciplina: disciplina.value?.nome, sigla: disciplina.value?.sigla, trimestre: sel.value.trimestre,
  });
}
/** A cada alteração (com uma pequena pausa, para não escrever a cada tecla). */
let temporizador;
watch(() => linhas.value.map((l) => l.ed.join('|')).join('\n'), () => {
  clearTimeout(temporizador);
  temporizador = setTimeout(guardarNoAparelho, 250);
});

watch(() => [sel.value.turma, sel.value.disciplina, sel.value.trimestre].join(), () => {
  accao.erro.value = null;
  accao.sucesso.value = '';
  router.replace({ query: { turma: sel.value.turma, disciplina: sel.value.disciplina, trimestre: sel.value.trimestre } });
  grelha.executar();
});

// Escala, estado do trimestre, validação das células e MAC/MT previstos: as regras partilhadas da grelha (F5.5).
// As colunas da grelha são AV1-AV5, depois as provas (índices 5 e 6) e, no fim do ano, a PF.
const { escala, minima, pesos, publicada, abertoNaTurma, erroCelula, negativa, macPrevisto: mac, mtPrevista: mt } = useGrelhaNotas({
  avaliacao: av,
  linhas,
  estadoTrimestre,
  podeEditar: () => podeEditar.value,
  soMac,
  campos: { acs: (l) => l.ed.slice(0, 5), npp: (l) => l.ed[5], npt: (l) => l.ed[6] },
});
const podeEditar = computed(() => abertoNaTurma.value && !publicada.value);
/** A PF lança-se mesmo com o 3.º trimestre fechado (o exame é depois), até à publicação. */
const podePF = computed(() => iPF.value >= 0 && !publicada.value);
const editavel = (k) => (k === iPF.value ? podePF.value : podeEditar.value);
const aviso = computed(() => {
  if (!linhas.value.length || podeEditar.value) return '';
  if (podePF.value) return 'Trimestre fechado: só a PF pode ser lançada.';
  return publicada.value ? 'Notas já publicadas: só consulta.' : 'Trimestre fechado: só consulta.';
});

/** CAP = (MT1 + MT2 + MT3) / 3, com a MT deste trimestre a ser escrita. */
function cap(l) {
  if (!podeEditar.value) return l.cap ?? null;
  return mediaAnual([l.mts?.[0], l.mts?.[1], mt(l)]);
}
const pf = (l) => (podePF.value ? lerNota(l.ed[iPF.value]) : l.exame ?? null);
/**
 * CF, arredondada à unidade (9,5 → 10): CAP × 0,4 + PF × 0,6 nas classes de exame; nas outras, a média das três MT.
 * Sem nada alterado na linha, mostra a nota final do servidor (que já inclui os votos do conselho de notas, se os houver).
 */
function cf(l) {
  if (l.ed.join('|') === l.original && l.notaFinal !== null && l.notaFinal !== undefined) return l.notaFinal;
  return classificacaoFinal(cap(l), { classeDeExame: fimDoAno.value, pf: fimDoAno.value ? pf(l) : null });
}
const nomeFinal = computed(() => (fimDoAno.value ? 'CF' : nomeClassificacao(av.value?.nomeMedia)));
/** A nota final gravada inclui votos do conselho de notas? */
const comVotos = (l) => Boolean(l.votos) && l.ed.join('|') === l.original;
/** Nota gravada na coluna k, para a consulta. */
const lida = (l, k) => valorDe(l, COLUNAS.value[k].campo);

const alteradas = computed(() => linhas.value.filter((l) => l.ed.join('|') !== l.original));
/** Linhas com notas do trimestre alteradas (sem contar a PF) e linhas com a PF alterada. */
const semPF = (ed) => ed.filter((_, k) => k !== iPF.value).join('|');
const notasAlteradas = computed(() => alteradas.value.filter((l) => semPF(l.ed) !== semPF(l.original.split('|'))));
const pfAlteradas = computed(() => (iPF.value < 0 ? [] : alteradas.value.filter((l) => l.ed[iPF.value] !== l.original.split('|')[iPF.value])));
const porGravar = computed(() => (podeEditar.value || podePF.value) && alteradas.value.length > 0);
vigiarPorGravar(() => porGravar.value);
const temErros = computed(() => linhas.value.some((l) => l.ed.some(erroCelula)));
const completos = computed(() => linhas.value.filter((l) => mt(l) !== null).length);

// ---------------------------------------------------------------- Rede
const semRede = ref(false);
const online = ref(navigator.onLine);
/** Grava a grelha. Com porCima, grava sem a versão (depois de a pessoa escolher «Gravar por cima» num conflito). */
async function gravar({ porCima = false } = {}) {
  if (!porGravar.value || temErros.value || accao.ocupado.value) return;
  const corpo = podeEditar.value ? notasAlteradas.value.map((l) => ({
    matricula: l.matricula, ac: l.ed.slice(0, 5).map(lerNota),
    npp: soMac.value ? null : lerNota(l.ed[5]), npt: soMac.value ? null : lerNota(l.ed[6]),
  })) : [];
  // A PF vai para o exame da disciplina (uma PF apagada não se envia: corrige-se na direcção)
  const exames = podePF.value ? pfAlteradas.value.filter((l) => lerNota(l.ed[iPF.value]) !== null)
    .map((l) => ({ matricula: l.matricula, exame: lerNota(l.ed[iPF.value]) })) : [];
  const { turma: t, disciplina: d, trimestre } = sel.value;
  const k = chave.value;
  // Primeiro no aparelho, depois no servidor: se a rede falhar, nada se perde
  clearTimeout(temporizador);
  guardarNoAparelho();
  const r = await accao.correr(async () => {
    // Esta página tem o seu próprio rascunho no aparelho e volta a tentar sozinha: não usa a fila geral
    const query = { trimestre, ...(versao.value && porCima !== true ? { versao: versao.value } : {}) };
    if (corpo.length) await notas.gravarGrelha(t, d, corpo, query, { fila: false });
    if (exames.length) await notas.gravarExames(t, d, exames, undefined, { fila: false });
    return true;
  }, 'Gravado.');
  if (r) {
    semRede.value = false;
    apagarRascunho(k);
    await grelha.executar();
  } else if (accao.erro.value?.codigo === 'SEM_LIGACAO') {
    // Fica no aparelho; volta a tentar quando a rede voltar (e a cada 20 segundos)
    accao.erro.value = null;
    semRede.value = true;
  }
}
/** Conflito de versão: recarrega a grelha (as notas por gravar ficam no aparelho e voltam onde a outra pessoa não mexeu). */
async function recarregarGrelha() {
  guardarNoAparelho();
  accao.erro.value = null;
  await grelha.executar();
}
const aoVoltarRede = () => { online.value = true; if (semRede.value) gravar(); };
const aoPerderRede = () => { online.value = false; };
const repetir = setInterval(() => { if (semRede.value && porGravar.value) gravar(); }, 20_000);

// ---------------------------------------------------------------- Colar
const colagem = ref('');
let limparColagem;
/** Colar várias notas: as linhas descem pelos alunos seguintes, as tabulações passam às colunas seguintes. */
function colar(e, linha, coluna) {
  const matriz = lerColagem(e.clipboardData?.getData('text'));
  if (!matriz) return;
  e.preventDefault();
  let coladas = 0;
  let fora = 0;
  matriz.forEach((valores, r) => valores.forEach((v, c) => {
    const l = linhas.value[linha + r];
    if (!l || coluna + c >= COLUNAS.value.length || !editavel(coluna + c)) { if (v !== '') fora += 1; return; }
    l.ed[coluna + c] = v;
    coladas += 1;
  }));
  colagem.value = `${coladas} ${coladas === 1 ? 'nota colada' : 'notas coladas'}${fora ? ` (${fora} não couberam)` : ''}.`;
  clearTimeout(limparColagem);
  limparColagem = setTimeout(() => { colagem.value = ''; }, 6000);
}

// ---------------------------------------------------------------- Mini-pauta em Excel
const anoLectivo = computed(() => (anos.dados.value.find((a) => a.id === detalhe.dados.value?.anoLectivoId)
  ?? anos.dados.value.find((a) => a.activo))?.designacao ?? '');
/** Os dados do modelo: esta turma, disciplina e trimestre, com as notas que estão na grelha. */
const dadosModelo = () => ({
  escola: area.dados.value?.escola?.nome, turma: turma.value?.designacao, disciplina: disciplina.value?.nome,
  trimestre: sel.value.trimestre, anoLectivo: anoLectivo.value, professor: area.dados.value?.nome,
  colunas: COLUNAS.value, linhas: linhas.value, escala: escala.value, minima: minima.value, pesos: pesos.value,
  soMac: soMac.value, tecnico: Boolean(av.value?.tecnico), classeDeExame: Boolean(av.value?.classeDeExame),
});
const aplicarExcel = (dados) => aplicarMiniPauta(dados, linhas.value, COLUNAS.value, editavel);

// ---------------------------------------------------------------- Teclado
const tabela = ref(null);
function focar(linha, coluna) {
  const el = tabela.value?.querySelector(`input[data-l="${linha}"][data-c="${coluna}"]`);
  if (el) { el.focus(); return true; }
  return false;
}
function tecla(e, linha, coluna) {
  // Cartões (telemóvel): Enter segue para a nota seguinte do mesmo aluno; no fim, para o aluno seguinte
  if (telemovel.value && e.key === 'Enter') {
    e.preventDefault();
    if (!focar(linha, coluna + 1)) focar(linha + 1, 0);
    return;
  }
  if (e.key === 'Enter' || e.key === 'ArrowDown') {
    e.preventDefault();
    // No fim da coluna, passa ao primeiro aluno da coluna seguinte
    if (!focar(linha + 1, coluna) && e.key === 'Enter') focar(0, coluna + 1);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    focar(linha - 1, coluna);
  }
}
function atalhos(e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); gravar(); }
}
const avisarSaida = (e) => {
  clearTimeout(temporizador);
  guardarNoAparelho();
  if (porGravar.value) { e.preventDefault(); e.returnValue = ''; }
};
const EVENTOS = [['keydown', atalhos], ['beforeunload', avisarSaida], ['online', aoVoltarRede], ['offline', aoPerderRede]];
onMounted(() => EVENTOS.forEach(([n, f]) => window.addEventListener(n, f)));
onBeforeUnmount(() => {
  clearTimeout(temporizador);
  guardarNoAparelho();
  EVENTOS.forEach(([n, f]) => window.removeEventListener(n, f));
  clearInterval(repetir);
  clearTimeout(limparColagem);
});
onBeforeRouteLeave(() => !porGravar.value || confirm('As notas por gravar ficam guardadas neste aparelho. Sair na mesma?'));

</script>

<template>
  <h1 class="h4 mb-3">Lançar notas</h1>

  <EstadoPedido :carregando="area.carregando.value" :erro="area.erro.value" :vazio="area.dados.value && turmas.length === 0"
                texto-vazio="Não tem turmas com notas no ano lectivo activo." @repetir="area.executar()">
    <!-- Filtro: recolhe-se e mostra numa linha o que está escolhido (no telemóvel começa recolhido) -->
    <FiltroRecolhivel class="filtro" :resumo="resumoFiltro" :aberto="!telemovel">
      <div class="row g-2">
        <div class="col-6 col-md-3">
          <label class="form-label" for="f-classe">Classe</label>
          <select id="f-classe" class="form-select" :value="sel.classe" @change="mudar('classe', $event.target.value, $event)">
            <option v-for="c in classes" :key="c.codigo" :value="c.codigo">{{ c.designacao }}</option>
          </select>
        </div>
        <div class="col-6 col-md-3">
          <label class="form-label" for="f-turma">Turma</label>
          <select id="f-turma" class="form-select" :value="sel.turma" @change="mudar('turma', $event.target.value, $event)">
            <option v-for="t in turmasDaClasse" :key="t.id" :value="t.id">{{ t.designacao.replace(/^\S+\s/, '') }}</option>
          </select>
        </div>
        <div class="col-6 col-md-3">
          <label class="form-label" for="f-disciplina">Disciplina</label>
          <select id="f-disciplina" class="form-select" :value="sel.disciplina" @change="mudar('disciplina', $event.target.value, $event)">
            <option v-for="d in turma?.disciplinas ?? []" :key="d.id" :value="d.id">{{ d.nome }}</option>
          </select>
        </div>
        <div class="col-6 col-md-3">
          <label class="form-label" for="f-trimestre">Trimestre</label>
          <select id="f-trimestre" class="form-select" :value="sel.trimestre" @change="mudar('trimestre', $event.target.value, $event)">
            <option v-for="x in trimestres" :key="x.numero" :value="x.numero">{{ x.numero }}.º trimestre{{ x.aberto ? '' : ' (fechado)' }}</option>
          </select>
        </div>
      </div>
    </FiltroRecolhivel>

    <!-- Datas das provas deste trimestre (não há provas no 3.º trimestre da classe de exame) -->
    <DatasProvas v-if="sel.turma && sel.disciplina && linhas.length && !soMac" :turma="sel.turma" :disciplina="sel.disciplina"
                 :trimestre="sel.trimestre" :tecnico="Boolean(av?.tecnico)" />

    <MensagemAccao :erro="accao.erro.value" />
    <div v-if="accao.erro.value?.codigo === CONFLITO_VERSAO" class="d-flex flex-wrap gap-2 mb-3" data-conflito-versao>
      <button type="button" class="btn btn-sm btn-primary" @click="recarregarGrelha">Recarregar a grelha</button>
      <button type="button" class="btn btn-sm btn-outline-danger" @click="gravar({ porCima: true })">Gravar por cima</button>
    </div>
    <div v-if="recuperadas.repostas || recuperadas.ignoradas" class="recuperadas" role="status">
      <span v-if="recuperadas.repostas">
        Recuperámos as notas por gravar de {{ recuperadas.repostas }} {{ recuperadas.repostas === 1 ? 'aluno' : 'alunos' }},
        guardadas neste aparelho. Falta gravar.
      </span>
      <span v-if="recuperadas.ignoradas">
        {{ recuperadas.ignoradas }} {{ recuperadas.ignoradas === 1 ? 'aluno mudou' : 'alunos mudaram' }} noutro aparelho: ficou a versão gravada.
      </span>
      <button type="button" class="btn-close btn-sm ms-auto" aria-label="Fechar" @click="recuperadas = { repostas: 0, ignoradas: 0 }" />
    </div>

    <!-- Grelha -->
    <EstadoPedido :carregando="grelha.carregando.value && !linhas.length" :erro="grelha.erro.value"
                  :vazio="!grelha.carregando.value && linhas.length === 0" texto-vazio="A turma não tem alunos." @repetir="grelha.executar()">
      <MiniPautaExcel :modelo="dadosModelo" :nome-ficheiro="nomeModelo(disciplina?.sigla, turma?.designacao, sel.trimestre)"
                      :conferir="{ disciplina: disciplina?.nome, sigla: disciplina?.sigla, turma: turma?.designacao, trimestre: sel.trimestre }"
                      :pode-carregar="podeEditar || podePF" :aplicar="aplicarExcel" :chave="`${sel.turma}|${sel.disciplina}|${sel.trimestre}`" />
      <form class="card shadow-sm grelha-cartao mini-pauta" :aria-label="`Notas de ${disciplina?.nome ?? ''}`" @submit.prevent="gravar">
        <div v-if="!telemovel" ref="tabela" class="grelha-rolar">
          <table class="table table-sm mb-0 grelha">
            <thead>
              <tr>
                <th scope="col" class="aluno">Aluno</th>
                <template v-for="(c, k) in colunasNota" :key="c.campo">
                  <th scope="col" :class="{ prova: ehProva(c) }" :title="c.titulo">{{ c.nome }}</th>
                  <th v-if="k === 4" scope="col" class="calc" title="Média das avaliações contínuas">MAC</th>
                </template>
                <th scope="col" class="calc mt" :title="soMac ? 'Média do trimestre (igual ao MAC)' : 'Média do trimestre'">MT</th>
                <template v-if="fimDoAno">
                  <th scope="col" class="calc fim" title="Classificação anual: (MT1 + MT2 + MT3) / 3">CAP</th>
                  <th scope="col" class="prova" title="Prova final (exame)">PF</th>
                  <th scope="col" class="calc" title="Classificação final: CAP × 0,4 + PF × 0,6, arredondada à unidade">CF</th>
                </template>
                <th v-else-if="finalSemExame" scope="col" class="calc fim" title="Classificação final: (MT1 + MT2 + MT3) / 3, arredondada à unidade">{{ nomeFinal }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(l, i) in linhas" :key="l.matricula" :class="{ alterada: porGravar && l.ed.join('|') !== l.original }">
                <!-- Na grelha, só o primeiro e o último nome; o nome completo aparece ao passar o rato (e no mapa geral) -->
                <th scope="row" class="aluno" :title="l.aluno.nome"><span class="numero">{{ i + 1 }}</span>{{ primeiroEUltimoNome(l.aluno.nome) }}</th>
                <template v-for="(c, k) in colunasNota" :key="c.campo">
                  <td :class="{ prova: ehProva(c) }">
                    <input v-if="editavel(k)" v-model="l.ed[k]" class="nota" :class="{ invalida: erroCelula(l.ed[k]) }"
                           inputmode="decimal" autocomplete="off" placeholder=" " :data-l="i" :data-c="k"
                           :aria-label="`${c.titulo} de ${l.aluno.nome}`" :title="erroCelula(l.ed[k])"
                           @focus="$event.target.select()" @keydown="tecla($event, i, k)" @paste="colar($event, i, k)" />
                    <span v-else :class="{ negativa: k >= 5 && negativa(lida(l, k)), vazio: lida(l, k) === null }">{{ nota1(lida(l, k)) }}</span>
                  </td>
                  <td v-if="k === 4" class="calc" :class="{ negativa: negativa(mac(l)), vazio: mac(l) === null }">{{ nota1(mac(l)) }}</td>
                </template>
                <td class="calc mt" :class="{ negativa: negativa(mt(l)), vazio: mt(l) === null }">{{ nota1(mt(l)) }}</td>
                <template v-if="fimDoAno">
                  <td class="calc fim" :class="{ negativa: negativa(cap(l)), vazio: cap(l) === null }" data-coluna="cap">{{ nota1(cap(l)) }}</td>
                  <td class="prova">
                    <input v-if="podePF" v-model="l.ed[iPF]" class="nota" :class="{ invalida: erroCelula(l.ed[iPF]) }"
                           inputmode="decimal" autocomplete="off" placeholder=" " :data-l="i" :data-c="iPF"
                           :aria-label="`Prova final (exame) de ${l.aluno.nome}`" :title="erroCelula(l.ed[iPF])"
                           @focus="$event.target.select()" @keydown="tecla($event, i, iPF)" @paste="colar($event, i, iPF)" />
                    <span v-else :class="{ negativa: negativa(l.exame), vazio: l.exame === null }">{{ nota1(l.exame) }}</span>
                  </td>
                  <td class="calc" :class="{ negativa: negativa(cf(l)), vazio: cf(l) === null }" data-coluna="cf">{{ notaInteira(cf(l)) }}<sup v-if="comVotos(l)" class="ms-1" title="Inclui votos do conselho de notas">v</sup></td>
                </template>
                <td v-else-if="finalSemExame" class="calc fim" :class="{ negativa: negativa(cf(l)), vazio: cf(l) === null }" data-coluna="cf">{{ notaInteira(cf(l)) }}<sup v-if="comVotos(l)" class="ms-1" title="Inclui votos do conselho de notas">v</sup></td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Telemóvel: um cartão por aluno, com as caixas de nota grandes e as médias calculadas por baixo -->
        <ol v-else ref="tabela" class="cartoes-notas list-unstyled mb-0">
          <li v-for="(l, i) in linhas" :key="l.matricula" class="cartao-aluno" :class="{ alterada: porGravar && l.ed.join('|') !== l.original }">
            <p class="cartao-nome"><span class="numero">{{ i + 1 }}</span>{{ l.aluno.nome }}</p>
            <div class="cartao-campos">
              <label v-for="(c, k) in COLUNAS" :key="c.campo" class="campo" :class="{ prova: ehProva(c) }">
                <span class="campo-nome" :title="c.titulo">{{ c.nome }}</span>
                <input v-if="editavel(k)" v-model="l.ed[k]" class="nota" :class="{ invalida: erroCelula(l.ed[k]) }"
                       inputmode="decimal" autocomplete="off" placeholder=" " :data-l="i" :data-c="k"
                       :aria-label="`${c.titulo} de ${l.aluno.nome}`" :title="erroCelula(l.ed[k])"
                       :enterkeyhint="k < COLUNAS.length - 1 || i < linhas.length - 1 ? 'next' : 'done'"
                       @focus="$event.target.select()" @keydown="tecla($event, i, k)" @paste="colar($event, i, k)" />
                <span v-else class="nota-lida" :class="{ negativa: k >= 5 && negativa(lida(l, k)), vazio: lida(l, k) === null }">{{ nota1(lida(l, k)) }}</span>
              </label>
            </div>
            <dl class="cartao-medias">
              <div><dt>MAC</dt><dd :class="{ negativa: negativa(mac(l)), vazio: mac(l) === null }">{{ nota1(mac(l)) }}</dd></div>
              <div><dt>MT</dt><dd :class="{ negativa: negativa(mt(l)), vazio: mt(l) === null }">{{ nota1(mt(l)) }}</dd></div>
              <div v-if="fimDoAno"><dt>CAP</dt><dd :class="{ negativa: negativa(cap(l)), vazio: cap(l) === null }">{{ nota1(cap(l)) }}</dd></div>
              <div v-if="fimDoAno || finalSemExame"><dt>{{ nomeFinal }}</dt><dd :class="{ negativa: negativa(cf(l)), vazio: cf(l) === null }" data-coluna="cf">{{ notaInteira(cf(l)) }}</dd></div>
            </dl>
          </li>
        </ol>
        <div class="barra">
          <span class="progresso" :title="`Alunos com MT: ${completos} de ${linhas.length}`">
            <span class="progresso-trilho"><span :style="{ width: `${(completos / (linhas.length || 1)) * 100}%` }" /></span>
            {{ completos }}/{{ linhas.length }}
          </span>
          <span v-if="aviso" class="text-body-secondary small">{{ aviso }}</span>
          <template v-if="podeEditar || podePF">
            <span v-if="temErros" class="text-danger small">Corrija as notas a vermelho (0 a {{ escala }}).</span>
            <span v-else-if="porGravar && (semRede || !online)" class="estado sem-rede" role="status">
              Sem rede · {{ alteradas.length }} guardadas neste aparelho. Enviam-se quando a rede voltar.
            </span>
            <span v-else-if="porGravar" class="estado por-gravar">{{ alteradas.length }} por gravar · guardadas neste aparelho</span>
            <span v-else-if="accao.sucesso.value" class="estado gravado">Gravado</span>
            <span v-if="colagem" class="estado colagem" role="status">{{ colagem }}</span>
            <button type="submit" class="btn btn-primary ms-auto" :disabled="!porGravar || temErros || accao.ocupado.value">
              {{ accao.ocupado.value ? 'A gravar…' : 'Gravar' }}
            </button>
          </template>
        </div>
      </form>
    </EstadoPedido>
  </EstadoPedido>
</template>

<style scoped>
.filtro .form-label { font-size: var(--ge-fs-14); font-weight: 500; margin-bottom: 0.25rem; }
.estado { font-size: var(--ge-fs-14); font-weight: 500; }
.estado.por-gravar { color: #8a5a00; }
.estado.gravado { color: var(--bs-success); }
.estado.sem-rede { color: var(--bs-danger-text-emphasis); }
.estado.colagem { color: var(--bs-primary-text-emphasis); }
.recuperadas {
  display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.75rem; margin-bottom: 0.75rem; padding: 0.6rem 0.9rem;
  border-radius: 0.75rem; font-size: 0.875rem;
  background: #fff4dc; color: #6b4600; border: 1px solid #f6d48f;
}
</style>
