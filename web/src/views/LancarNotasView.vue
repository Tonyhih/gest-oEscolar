<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { api } from '@/api/cliente.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { aplicarRascunho, apagarRascunho, chaveRascunho, guardarRascunho, lerColagem, lerRascunho } from '@/util/rascunhoNotas.js';
import { lerNota, nota1, notaInteira } from '@/util/formatar.js';
import { primeiroEUltimoNome } from '@/util/disciplinas.js';
import { arredondar, macPonderada, mtDe, PESOS_AC } from '@/util/avaliacao.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import DatasProvas from '@/components/DatasProvas.vue';
import { ACEITES_MINI_PAUTA, ErroFicheiro, aplicarMiniPauta, conferirMiniPauta, lerFicheiroMiniPauta, modeloMiniPauta, nomeModelo }
  from '@/util/miniPautaExcel.js';

// Lançar notas: o professor escolhe classe, turma, disciplina e trimestre no filtro e preenche a grelha.
// Enter ou ↓ passa ao aluno seguinte na mesma coluna; ↑ volta ao anterior; Ctrl+S grava.
// O que ainda não foi gravado fica guardado neste aparelho e é enviado quando a rede voltar.
// Colar uma coluna (ou várias, de uma folha de cálculo) preenche os alunos seguintes.
// A mini-pauta em Excel: descarregar o modelo (já com as notas) e carregá-lo preenchido, para rever e gravar.
const route = useRoute();
const auth = useAutenticacao();
const router = useRouter();
const accao = useAccao();

// ---------------------------------------------------------------- Filtro
const area = usePedido(() => api.get('/professores/eu'));
const anos = usePedido(() => api.get('/anos-lectivos'), { inicial: [] });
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

const detalhe = usePedido(() => (sel.value.turma ? api.get(`/turmas/${sel.value.turma}`) : null), { imediato: false });
const av = computed(() => detalhe.dados.value?.avaliacao);
const escala = computed(() => av.value?.escalaMaxima ?? 20);
const minima = computed(() => av.value?.notaMinimaAprovacao ?? 10);
const pesos = computed(() => av.value?.pesosAc ?? PESOS_AC);
const trimestres = computed(() => {
  const ano = anos.dados.value.find((a) => a.id === detalhe.dados.value?.anoLectivoId) ?? anos.dados.value.find((a) => a.activo);
  return ano?.trimestres ?? [1, 2, 3].map((numero) => ({ numero, aberto: false }));
});
const estadoTrimestre = computed(() => trimestres.value.find((x) => x.numero === sel.value.trimestre));

// ---------------------------------------------------------------- Regras da classe
// Ensino geral: AC1–AC5 (→ MAC), NPP e NPT; MT = (MAC + NPP + NPT) / 3.
//   Classe de exame, 3.º trimestre: só AC (MT = MAC), e no fim do ano CAP, PF (prova final) e CF.
// Ensino técnico: AC1–AC5, CP1 e CP2 em todos os trimestres; MT = (MAC + CP1 + CP2) / 3 (CP1 e CP2 vão em npp e npt).
//   Classe de exame, 3.º trimestre: também CAP, PF e CF.
/** As colunas da grelha aberta (fixadas ao carregar, para ficarem certas com as notas em edição). */
const COLUNAS = ref([]);
const fimDoAno = ref(false);
const soMac = ref(false);
function colunasDe(a, trimestre) {
  const exame = Boolean(a?.classeDeExame);
  const tecnico = Boolean(a?.tecnico);
  soMac.value = exame && !tecnico && trimestre === 3;
  fimDoAno.value = exame && trimestre === 3;
  const provas = soMac.value ? []
    : tecnico ? [{ nome: 'CP1', campo: 'npp', titulo: '1.ª prova do professor' }, { nome: 'CP2', campo: 'npt', titulo: '2.ª prova do professor' }]
      : [{ nome: 'NPP', campo: 'npp', titulo: 'Prova do professor' }, { nome: 'NPT', campo: 'npt', titulo: 'Prova trimestral' }];
  return [
    ...[1, 2, 3, 4, 5].map((k) => ({ nome: `AV${k}`, campo: `ac${k}`, titulo: `Avaliação contínua ${k}` })),
    ...provas,
    ...(fimDoAno.value ? [{ nome: 'PF', campo: 'exame', titulo: 'Prova final (exame)' }] : []),
  ];
}
/** Índice da coluna da PF (ou -1) e das colunas das notas do trimestre (AC e provas). */
const iPF = computed(() => COLUNAS.value.findIndex((c) => c.campo === 'exame'));
const colunasNota = computed(() => COLUNAS.value.filter((c) => c.campo !== 'exame'));
/** Valor gravado de uma coluna. */
const valorDe = (l, campo) => (campo.startsWith('ac') ? l.ac[Number(campo.slice(2)) - 1] : l[campo]);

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
const txt = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','));
// Ao mudar os filtros depressa, uma resposta atrasada (de um filtro anterior) não substitui a grelha actual
let ultimoPedido = 0;
const grelha = usePedido(async () => {
  const { turma: t, disciplina: d, trimestre } = sel.value;
  const este = ++ultimoPedido;
  if (!t || !d) return [];
  // A configuração da classe decide as colunas: carrega-a antes da grelha
  if (detalhe.dados.value?.id !== t) await detalhe.executar();
  const r = await api.get(`/turmas/${t}/disciplinas/${d}/notas`, { trimestre });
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

const publicada = computed(() => linhas.value[0]?.publicada ?? false);
const podeEditar = computed(() => Boolean(estadoTrimestre.value?.aberto) && !publicada.value);
/** A PF lança-se mesmo com o 3.º trimestre fechado (o exame é depois), até à publicação. */
const podePF = computed(() => iPF.value >= 0 && !publicada.value);
const editavel = (k) => (k === iPF.value ? podePF.value : podeEditar.value);
const aviso = computed(() => {
  if (!linhas.value.length || podeEditar.value) return '';
  if (podePF.value) return 'Trimestre fechado: só a PF pode ser lançada.';
  return publicada.value ? 'Notas já publicadas: só consulta.' : 'Trimestre fechado: só consulta.';
});

function erroCelula(valor) {
  const n = lerNota(valor);
  if (n === null) return '';
  if (Number.isNaN(n)) return 'Não é um número';
  if (n < 0 || n > escala.value) return `Entre 0 e ${escala.value}`;
  return '';
}
/** MAC e MT previstos enquanto o professor escreve (os oficiais são calculados pelo servidor ao gravar). */
function mac(l) {
  if (!podeEditar.value) return l.mac;
  const acs = l.ed.slice(0, 5).map(lerNota);
  if (acs.every((a) => a === null)) return l.ac.every((a) => a === null) ? l.mac : null;
  return macPonderada(acs, pesos.value);
}
function mt(l) {
  if (!podeEditar.value) return l.mt;
  return soMac.value ? mac(l) : mtDe(mac(l), lerNota(l.ed[5]), lerNota(l.ed[6]));
}
/** CAP = (MT1 + MT2 + MT3) / 3, com a MT deste trimestre a ser escrita. */
function cap(l) {
  if (!podeEditar.value) return l.cap ?? null;
  const mts = [l.mts?.[0], l.mts?.[1], mt(l)];
  return mts.some((v) => v === null || v === undefined) ? null : (mts[0] + mts[1] + mts[2]) / 3;
}
const pf = (l) => (podePF.value ? lerNota(l.ed[iPF.value]) : l.exame ?? null);
/**
 * CF = CAP × 0,4 + PF × 0,6, arredondada à unidade (9,5 → 10). Sem nada alterado na linha, mostra a nota
 * final do servidor (que já inclui os votos do conselho de notas, se os houver).
 */
function cf(l) {
  if (l.ed.join('|') === l.original && l.notaFinal !== null && l.notaFinal !== undefined) return l.notaFinal;
  const [c, p] = [cap(l), pf(l)];
  if (c === null || p === null || Number.isNaN(p)) return null;
  return arredondar(c * 0.4 + p * 0.6);
}
/** Nota gravada na coluna k, para a consulta. */
const lida = (l, k) => valorDe(l, COLUNAS.value[k].campo);
const negativa = (v) => v !== null && v !== undefined && v < minima.value;

const alteradas = computed(() => linhas.value.filter((l) => l.ed.join('|') !== l.original));
/** Linhas com notas do trimestre alteradas (sem contar a PF) e linhas com a PF alterada. */
const semPF = (ed) => ed.filter((_, k) => k !== iPF.value).join('|');
const notasAlteradas = computed(() => alteradas.value.filter((l) => semPF(l.ed) !== semPF(l.original.split('|'))));
const pfAlteradas = computed(() => (iPF.value < 0 ? [] : alteradas.value.filter((l) => l.ed[iPF.value] !== l.original.split('|')[iPF.value])));
const porGravar = computed(() => (podeEditar.value || podePF.value) && alteradas.value.length > 0);
const temErros = computed(() => linhas.value.some((l) => l.ed.some(erroCelula)));
const completos = computed(() => linhas.value.filter((l) => mt(l) !== null).length);

// ---------------------------------------------------------------- Rede
const semRede = ref(false);
const online = ref(navigator.onLine);
async function gravar() {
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
    if (corpo.length) await api.put(`/turmas/${t}/disciplinas/${d}/notas`, corpo, { trimestre }, { fila: false });
    if (exames.length) await api.put(`/turmas/${t}/disciplinas/${d}/exame`, exames, undefined, { fila: false });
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
const excel = ref({ ocupado: false, erro: '', resumo: '' });
const ficheiroExcel = ref(null);
/** Descarrega o modelo da mini-pauta desta turma, disciplina e trimestre, com as notas que estão na grelha. */
function descarregarModelo() {
  const bytes = modeloMiniPauta({
    escola: area.dados.value?.escola?.nome, turma: turma.value?.designacao, disciplina: disciplina.value?.nome,
    trimestre: sel.value.trimestre, anoLectivo: anoLectivo.value, professor: area.dados.value?.nome,
    colunas: COLUNAS.value, linhas: linhas.value, escala: escala.value, minima: minima.value, pesos: pesos.value,
    soMac: soMac.value, tecnico: Boolean(av.value?.tecnico),
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = nomeModelo(disciplina.value?.sigla, turma.value?.designacao, sel.value.trimestre);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** Lê a mini-pauta preenchida e põe as notas na grelha, por gravar. */
async function carregarExcel(e) {
  const f = e.target.files?.[0];
  e.target.value = ''; // o mesmo ficheiro pode voltar a ser escolhido
  if (!f) return;
  excel.value = { ocupado: true, erro: '', resumo: '' };
  try {
    const dados = await lerFicheiroMiniPauta(f);
    const errado = conferirMiniPauta(dados.meta, { disciplina: disciplina.value?.nome, turma: turma.value?.designacao, trimestre: sel.value.trimestre });
    if (errado) throw new ErroFicheiro(errado);
    if (!dados.alunos.length) throw new ErroFicheiro('O ficheiro não tem alunos na tabela da mini-pauta.');
    const r = aplicarMiniPauta(dados, linhas.value, COLUNAS.value, editavel);
    const partes = [r.notas
      ? `${r.notas} ${r.notas === 1 ? 'nota carregada' : 'notas carregadas'} de ${r.alunos} ${r.alunos === 1 ? 'aluno' : 'alunos'}. Reveja e carregue em «Gravar».`
      : 'O ficheiro não traz notas novas: a grelha já tem estas notas.'];
    if (r.naoEncontrados.length) {
      const nomes = r.naoEncontrados.slice(0, 3).join(', ') + (r.naoEncontrados.length > 3 ? '…' : '');
      partes.push(`${r.naoEncontrados.length} ${r.naoEncontrados.length === 1 ? 'aluno não está' : 'alunos não estão'} nesta turma: ${nomes}.`);
    }
    if (r.bloqueadas) partes.push(`${r.bloqueadas} ${r.bloqueadas === 1 ? 'nota ficou' : 'notas ficaram'} de fora (coluna fechada).`);
    if (r.semColuna.length) partes.push(`Colunas que não são deste trimestre, ignoradas: ${r.semColuna.map((c) => c.replace(/^ac/, 'AV').toUpperCase()).join(', ')}.`);
    excel.value = { ocupado: false, erro: '', resumo: partes.join(' ') };
  } catch (err) {
    excel.value = { ocupado: false, erro: err instanceof ErroFicheiro ? err.message : 'Não foi possível ler o ficheiro. Escolha a mini-pauta em Excel (.xlsx).', resumo: '' };
  }
}
watch(() => [sel.value.turma, sel.value.disciplina, sel.value.trimestre].join(), () => { excel.value = { ocupado: false, erro: '', resumo: '' }; });

// ---------------------------------------------------------------- Teclado
const tabela = ref(null);
function focar(linha, coluna) {
  const el = tabela.value?.querySelector(`input[data-l="${linha}"][data-c="${coluna}"]`);
  if (el) { el.focus(); return true; }
  return false;
}
function tecla(e, linha, coluna) {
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
    <!-- Filtro -->
    <section class="filtro card shadow-sm mb-3" aria-label="Filtro">
      <div class="card-body">
        <div class="filtro-titulo"><IconeMenu nome="filtro" :tamanho="16" />Filtro</div>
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
      </div>
    </section>

    <!-- Datas das provas deste trimestre (não há provas no 3.º trimestre da classe de exame) -->
    <DatasProvas v-if="sel.turma && sel.disciplina && linhas.length && !soMac" :turma="sel.turma" :disciplina="sel.disciplina"
                 :trimestre="sel.trimestre" :tecnico="Boolean(av?.tecnico)" />

    <MensagemAccao :erro="accao.erro.value" />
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
      <section class="excel" aria-label="Mini-pauta em Excel">
        <span class="excel-titulo"><IconeMenu nome="mapa-geral" :tamanho="16" />Mini-pauta em Excel</span>
        <button type="button" class="btn btn-sm btn-outline-primary" @click="descarregarModelo">Descarregar modelo</button>
        <template v-if="podeEditar || podePF">
          <button type="button" class="btn btn-sm btn-outline-primary" :disabled="excel.ocupado" @click="ficheiroExcel.click()">
            {{ excel.ocupado ? 'A ler…' : 'Carregar do Excel' }}
          </button>
          <input ref="ficheiroExcel" type="file" class="d-none" :accept="ACEITES_MINI_PAUTA" aria-label="Ficheiro da mini-pauta em Excel"
                 @change="carregarExcel" />
        </template>
        <span class="excel-ajuda">Preencha o modelo no Excel e carregue-o aqui: as notas entram na grelha para rever e gravar.</span>
      </section>
      <div v-if="excel.erro" class="alert alert-danger py-2 small" role="alert">{{ excel.erro }}</div>
      <div v-else-if="excel.resumo" class="excel-resumo" role="status">
        <span>{{ excel.resumo }}</span>
        <button type="button" class="btn-close btn-sm ms-auto" aria-label="Fechar" @click="excel.resumo = ''" />
      </div>
      <form class="card shadow-sm grelha-cartao" :aria-label="`Notas de ${disciplina?.nome ?? ''}`" @submit.prevent="gravar">
        <div ref="tabela" class="grelha-rolar">
          <table class="table table-sm mb-0 grelha">
            <thead>
              <tr>
                <th scope="col" class="aluno">Aluno</th>
                <template v-for="(c, k) in colunasNota" :key="c.campo">
                  <th scope="col" :title="c.titulo">{{ c.nome }}</th>
                  <th v-if="k === 4" scope="col" class="calc" title="Média das avaliações contínuas">MAC</th>
                </template>
                <th scope="col" class="calc" :title="soMac ? 'Média do trimestre (igual ao MAC)' : 'Média do trimestre'">MT</th>
                <template v-if="fimDoAno">
                  <th scope="col" class="calc fim" title="Classificação anual: (MT1 + MT2 + MT3) / 3">CAP</th>
                  <th scope="col" title="Prova final (exame)">PF</th>
                  <th scope="col" class="calc" title="Classificação final: CAP × 0,4 + PF × 0,6, arredondada à unidade">CF</th>
                </template>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(l, i) in linhas" :key="l.matricula" :class="{ alterada: porGravar && l.ed.join('|') !== l.original }">
                <!-- Na grelha, só o primeiro e o último nome; o nome completo aparece ao passar o rato (e no mapa geral) -->
                <th scope="row" class="aluno" :title="l.aluno.nome"><span class="numero">{{ i + 1 }}</span>{{ primeiroEUltimoNome(l.aluno.nome) }}</th>
                <template v-for="(c, k) in colunasNota" :key="c.campo">
                  <td>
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
                  <td>
                    <input v-if="podePF" v-model="l.ed[iPF]" class="nota" :class="{ invalida: erroCelula(l.ed[iPF]) }"
                           inputmode="decimal" autocomplete="off" placeholder=" " :data-l="i" :data-c="iPF"
                           :aria-label="`Prova final (exame) de ${l.aluno.nome}`" :title="erroCelula(l.ed[iPF])"
                           @focus="$event.target.select()" @keydown="tecla($event, i, iPF)" @paste="colar($event, i, iPF)" />
                    <span v-else :class="{ negativa: negativa(l.exame), vazio: l.exame === null }">{{ nota1(l.exame) }}</span>
                  </td>
                  <td class="calc" :class="{ negativa: negativa(cf(l)), vazio: cf(l) === null }" data-coluna="cf">{{ notaInteira(cf(l)) }}<sup v-if="l.votos && l.ed.join('|') === l.original" class="ms-1" title="Inclui votos do conselho de notas">v</sup></td>
                </template>
              </tr>
            </tbody>
          </table>
        </div>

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
      <p v-if="linhas.length && (soMac || fimDoAno || av?.tecnico)" class="small text-body-secondary mt-2 mb-0 regra">
        <template v-if="soMac">3.º trimestre da classe de exame: só avaliação contínua, MT = MAC. </template>
        <template v-else-if="av?.tecnico">CP1 e CP2: provas do professor · MT = (MAC + CP1 + CP2) / 3. </template>
        <template v-if="fimDoAno">CAP = (MT1 + MT2 + MT3) / 3 · PF: prova final (exame) · CF = CAP × 0,4 + PF × 0,6, arredondada à unidade.</template>
      </p>
    </EstadoPedido>
  </EstadoPedido>
</template>

<style scoped>
.filtro-titulo {
  display: flex; align-items: center; gap: 0.4rem; margin-bottom: 0.6rem;
  font-size: 0.75rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--bs-secondary-color);
}
.filtro .form-label { font-size: 0.8125rem; font-weight: 500; margin-bottom: 0.25rem; }

/* A grelha desliza dentro do cartão: o cabeçalho e a barra de gravar ficam sempre visíveis */
.grelha-cartao { overflow: hidden; }
.grelha-rolar { max-height: calc(100dvh - 17rem); min-height: 16rem; overflow: auto; }
.grelha { font-variant-numeric: tabular-nums; }
.grelha th, .grelha td { text-align: center; vertical-align: middle; padding: 0.2rem 0.25rem; white-space: nowrap; }
.grelha thead th {
  position: sticky; top: 0; z-index: 2; background: var(--ge-cabecalho-tabela);
  font-size: 0.75rem; letter-spacing: 0.04em; color: var(--bs-secondary-color); padding-block: 0.55rem; cursor: help;
}
.grelha .aluno {
  position: sticky; left: 0; z-index: 1; text-align: left; font-weight: 500; background: var(--bs-body-bg);
  min-width: 13rem; padding-inline: 0.75rem;
}
.grelha thead .aluno { z-index: 3; background: var(--ge-cabecalho-tabela); cursor: default; }
.numero { display: inline-block; width: 1.75rem; color: var(--bs-secondary-color); font-weight: 400; font-size: 0.8125rem; }
.grelha tbody tr:hover > :not(.calc) { background: var(--bs-tertiary-bg); }
.vazio { color: var(--bs-border-color); }
.grelha tbody tr.alterada .aluno { box-shadow: inset 3px 0 0 var(--ge-amarelo); }
.grelha .calc { background: var(--bs-primary-bg-subtle); font-weight: 600; min-width: 3.5rem; }
.grelha td.mt { border-left: 2px solid var(--ge-borda); }
.grelha .fim { border-left: 2px solid var(--ge-borda); }
.negativa { color: var(--bs-danger) !important; }

.nota {
  width: 3.4rem; height: 2.1rem; text-align: center; font: inherit; font-variant-numeric: tabular-nums;
  border: 1px solid var(--bs-border-color); border-radius: 0.5rem; background: var(--bs-body-bg);
  transition: border-color 0.1s ease, box-shadow 0.1s ease;
}
.nota:focus { outline: none; border-color: var(--bs-primary); box-shadow: 0 0 0 3px rgba(28, 61, 110, 0.18); }
.nota.invalida { border-color: var(--bs-danger); background: var(--bs-danger-bg-subtle); }

.barra {
  display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem;
  padding: 0.65rem 1rem; border-top: 1px solid var(--bs-border-color); background: var(--bs-body-bg);
}
.progresso { display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; color: var(--bs-secondary-color); }
.progresso-trilho { width: 6rem; height: 0.375rem; border-radius: 1rem; background: var(--bs-secondary-bg); overflow: hidden; }
.progresso-trilho > span { display: block; height: 100%; background: var(--bs-success); transition: width 0.2s ease; }
.estado { font-size: 0.8125rem; font-weight: 500; }
.estado.por-gravar { color: #8a5a00; }
.estado.gravado { color: var(--bs-success); }
.estado.sem-rede { color: var(--bs-danger-text-emphasis); }
.estado.colagem { color: var(--bs-primary-text-emphasis); }
.recuperadas {
  display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.75rem; margin-bottom: 0.75rem; padding: 0.6rem 0.9rem;
  border-radius: 0.75rem; font-size: 0.875rem;
  background: #fff4dc; color: #6b4600; border: 1px solid #f6d48f;
}
.excel { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.6rem; margin-bottom: 0.75rem; }
.excel-titulo {
  display: inline-flex; align-items: center; gap: 0.4rem; margin-right: 0.25rem;
  font-size: 0.75rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--bs-secondary-color);
}
.excel-ajuda { flex-basis: 100%; font-size: 0.8125rem; color: var(--bs-secondary-color); }
.excel-resumo {
  display: flex; align-items: center; gap: 0.75rem; margin-bottom: 0.75rem; padding: 0.6rem 0.9rem; border-radius: 0.75rem;
  font-size: 0.875rem; background: var(--bs-primary-bg-subtle); color: var(--bs-primary-text-emphasis); border: 1px solid var(--bs-primary-border-subtle);
}
/* Telemóvel: nome mais estreito, para caberem mais notas */
@media (max-width: 575.98px) {
  .grelha .aluno { min-width: 0; max-width: 8.75rem; overflow: hidden; text-overflow: ellipsis; padding-inline: 0.5rem; font-size: 0.875rem; }
  .numero { width: 1.35rem; }
  .nota { width: 3rem; }
  .grelha-rolar { max-height: calc(100dvh - 9rem); }
}
@media (prefers-reduced-motion: reduce) { .progresso-trilho > span, .nota { transition: none; } }
</style>
