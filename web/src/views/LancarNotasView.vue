<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { api } from '@/api/cliente.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { aplicarRascunho, apagarRascunho, chaveRascunho, guardarRascunho, lerColagem, lerRascunho } from '@/util/rascunhoNotas.js';
import { lerNota, nota1 } from '@/util/formatar.js';
import { primeiroEUltimoNome } from '@/util/disciplinas.js';
import { macPonderada, mtDe, PESOS_AC } from '@/util/avaliacao.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

// Lançar notas: o professor escolhe classe, turma, disciplina e trimestre no filtro e preenche a grelha.
// Enter ou ↓ passa ao aluno seguinte na mesma coluna; ↑ volta ao anterior; Ctrl+S grava.
// O que ainda não foi gravado fica guardado neste aparelho e é enviado quando a rede voltar.
// Colar uma coluna (ou várias, de uma folha de cálculo) preenche os alunos seguintes.
const route = useRoute();
const auth = useAutenticacao();
const router = useRouter();
const accao = useAccao();
const COLUNAS = ['AC1', 'AC2', 'AC3', 'AC4', 'AC5', 'NPP', 'NPT'];
const TITULOS = {
  AC1: 'Avaliação contínua 1', AC2: 'Avaliação contínua 2', AC3: 'Avaliação contínua 3', AC4: 'Avaliação contínua 4',
  AC5: 'Avaliação contínua 5', NPP: 'Prova do professor', NPT: 'Prova trimestral',
};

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
const grelha = usePedido(async () => {
  const { turma: t, disciplina: d, trimestre } = sel.value;
  if (!t || !d) return [];
  const r = await api.get(`/turmas/${t}/disciplinas/${d}/notas`, { trimestre });
  // Os campos são texto para aceitar a vírgula decimal ("12,5")
  const novas = r.map((l) => {
    const ed = [...l.ac.map(txt), txt(l.npp), txt(l.npt)];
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

watch(() => sel.value.turma, (t) => { if (t) detalhe.executar(); });
watch(() => [sel.value.turma, sel.value.disciplina, sel.value.trimestre].join(), () => {
  accao.erro.value = null;
  accao.sucesso.value = '';
  router.replace({ query: { turma: sel.value.turma, disciplina: sel.value.disciplina, trimestre: sel.value.trimestre } });
  grelha.executar();
});

const publicada = computed(() => linhas.value[0]?.publicada ?? false);
const podeEditar = computed(() => Boolean(estadoTrimestre.value?.aberto) && !publicada.value);
const aviso = computed(() => {
  if (!linhas.value.length || podeEditar.value) return '';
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
const mt = (l) => (podeEditar.value ? mtDe(mac(l), lerNota(l.ed[5]), lerNota(l.ed[6])) : l.mt);
/** Nota gravada na coluna k (AC1–AC5, NPP, NPT), para a consulta. */
const lida = (l, k) => (k < 5 ? l.ac[k] : k === 5 ? l.npp : l.npt);
const negativa = (v) => v !== null && v !== undefined && v < minima.value;

const alteradas = computed(() => linhas.value.filter((l) => l.ed.join('|') !== l.original));
const porGravar = computed(() => podeEditar.value && alteradas.value.length > 0);
const temErros = computed(() => linhas.value.some((l) => l.ed.some(erroCelula)));
const completos = computed(() => linhas.value.filter((l) => mt(l) !== null).length);

// ---------------------------------------------------------------- Rede
const semRede = ref(false);
const online = ref(navigator.onLine);
async function gravar() {
  if (!porGravar.value || temErros.value || accao.ocupado.value) return;
  const corpo = alteradas.value.map((l) => ({
    matricula: l.matricula, ac: l.ed.slice(0, 5).map(lerNota), npp: lerNota(l.ed[5]), npt: lerNota(l.ed[6]),
  }));
  const { turma: t, disciplina: d, trimestre } = sel.value;
  const k = chave.value;
  // Primeiro no aparelho, depois no servidor: se a rede falhar, nada se perde
  clearTimeout(temporizador);
  guardarNoAparelho();
  const r = await accao.correr(() => api.put(`/turmas/${t}/disciplinas/${d}/notas`, corpo, { trimestre }), 'Gravado.');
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
    if (!l || coluna + c >= COLUNAS.length) { if (v !== '') fora += 1; return; }
    l.ed[coluna + c] = v;
    coladas += 1;
  }));
  colagem.value = `${coladas} ${coladas === 1 ? 'nota colada' : 'notas coladas'}${fora ? ` (${fora} não couberam)` : ''}.`;
  clearTimeout(limparColagem);
  limparColagem = setTimeout(() => { colagem.value = ''; }, 6000);
}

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
      <form class="card shadow-sm grelha-cartao" :aria-label="`Notas de ${disciplina?.nome ?? ''}`" @submit.prevent="gravar">
        <div ref="tabela" class="grelha-rolar">
          <table class="table table-sm mb-0 grelha">
            <thead>
              <tr>
                <th scope="col" class="aluno">Aluno</th>
                <th v-for="c in COLUNAS.slice(0, 5)" :key="c" scope="col" :title="TITULOS[c]">{{ c }}</th>
                <th scope="col" class="calc" title="Média das avaliações contínuas">MAC</th>
                <th v-for="c in COLUNAS.slice(5)" :key="c" scope="col" :title="TITULOS[c]">{{ c }}</th>
                <th scope="col" class="calc" title="Média do trimestre">MT</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(l, i) in linhas" :key="l.matricula" :class="{ alterada: podeEditar && l.ed.join('|') !== l.original }">
                <!-- Na grelha, só o primeiro e o último nome; o nome completo aparece ao passar o rato (e no mapa geral) -->
                <th scope="row" class="aluno" :title="l.aluno.nome"><span class="numero">{{ i + 1 }}</span>{{ primeiroEUltimoNome(l.aluno.nome) }}</th>
                <template v-for="(c, k) in COLUNAS" :key="c">
                  <td v-if="k === 5" class="calc" :class="{ negativa: negativa(mac(l)), vazio: mac(l) === null }">{{ nota1(mac(l)) }}</td>
                  <td>
                    <input v-if="podeEditar" v-model="l.ed[k]" class="nota" :class="{ invalida: erroCelula(l.ed[k]) }"
                           inputmode="decimal" autocomplete="off" placeholder=" " :data-l="i" :data-c="k"
                           :aria-label="`${TITULOS[c]} de ${l.aluno.nome}`" :title="erroCelula(l.ed[k])"
                           @focus="$event.target.select()" @keydown="tecla($event, i, k)" @paste="colar($event, i, k)" />
                    <span v-else :class="{ negativa: k >= 5 && negativa(lida(l, k)), vazio: lida(l, k) === null }">{{ nota1(lida(l, k)) }}</span>
                  </td>
                </template>
                <td class="calc mt" :class="{ negativa: negativa(mt(l)), vazio: mt(l) === null }">{{ nota1(mt(l)) }}</td>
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
          <template v-else>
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
/* Telemóvel: nome mais estreito, para caberem mais notas */
@media (max-width: 575.98px) {
  .grelha .aluno { min-width: 0; max-width: 8.75rem; overflow: hidden; text-overflow: ellipsis; padding-inline: 0.5rem; font-size: 0.875rem; }
  .numero { width: 1.35rem; }
  .nota { width: 3rem; }
  .grelha-rolar { max-height: calc(100dvh - 9rem); }
}
@media (prefers-reduced-motion: reduce) { .progresso-trilho > span, .nota { transition: none; } }
</style>
