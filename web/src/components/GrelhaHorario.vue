<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { DIAS, LUGARES, NOMES_TURNOS, TEMPOS, TURNOS, lugaresEmEspacos, noOposto, semanaDoProfessor, turnoOposto } from '@/dominio/horario/problema.js';
import { destino, nomeDoLugar, porNoOposto } from '@/dominio/horario/mover.js';
import { useLupa } from '@/composables/useLupa.js';

// A semana de uma turma ou de um professor (RF119): seis tempos por dia; o sábado é sempre de manhã.
// Uma aula muda-se a arrastar (no telemóvel, depois de um toque demorado) ou a tocar nela e depois no lugar novo (RF124).
// Com uma aula na mão, cada lugar mostra logo se a pode receber. As aulas no período oposto (RF126, RF127) têm um bloco à
// parte, com quadrados «+» para pôr lá outras.
const props = defineProps({
  problema: { type: Object, required: true },
  grelha: { type: Array, required: true },
  fixas: { type: Array, required: true },
  horas: { type: Array, required: true },     // por turno, as horas dos seis tempos («7h30–8h15»)
  turma: { type: Number, default: -1 },       // índice da turma, ou -1
  professor: { type: Number, default: -1 },   // índice do professor, ou -1
  bloqueada: { type: Boolean, default: false },
});
const emit = defineEmits(['fixar', 'mover', 'por', 'tirar']);

const ehTurma = computed(() => props.turma >= 0);
const actual = computed(() => props.problema.turmas[props.turma]);
/** Numa turma trancada (RF130) ou enquanto se gera, não se mexe em nenhuma aula. */
const trancada = computed(() => Boolean(ehTurma.value && props.problema.trancadas?.[props.turma]));
const parada = computed(() => props.bloqueada || trancada.value);
// O sábado só aparece quando lá há aulas: o gerador só o usa quando não cabem de segunda a sexta
const temSabado = (i) => props.grelha[i].some((k, l) => k >= 0 && l >= 30 && l < LUGARES);
const colunas = computed(() => DIAS.map((nome, d) => ({ nome, d })).filter(({ d }) => d < 5
  || (ehTurma.value ? temSabado(props.turma) : props.problema.turmas.some((_, i) => temSabado(i)))));

// O bloco do período oposto aparece quando a turma lá tem aulas ou quando se quer pôr uma
const aberto = ref(false);
const temOposto = computed(() => ehTurma.value && props.grelha[props.turma].some((k, l) => k >= 0 && noOposto(l)));
const oposto = computed(() => (ehTurma.value ? turnoOposto(actual.value.turno) : -1));
const daTurma = computed(() => [{ turno: actual.value.turno, desde: 0 }, ...(aberto.value || temOposto.value ? [{ turno: oposto.value, desde: LUGARES }] : [])]);
const blocos = computed(() => (ehTurma.value ? daTurma.value : semanaDoProfessor(props.problema, props.grelha, props.professor).map((b) => ({ ...b, desde: 0 })))
  .map((b) => ({ ...b, nome: NOMES_TURNOS[TURNOS[b.turno]], horas: props.horas[b.turno].map((h) => h.split('–')), linhas: Array.from({ length: TEMPOS }, (_, h) => colunas.value.map(({ d }) => celula(b, d, h))) })));

/** Por turma e lugar, o nome do espaço da escola em que a aula é (RF132). Só as turmas à vista. */
const espacos = computed(() => new Map(props.problema.espacos?.length ? props.problema.turmas.flatMap((t, i) => (ehTurma.value && i !== props.turma ? []
  : lugaresEmEspacos(t, props.grelha[i]).map(({ espaco, lugar }) => [`${i}:${lugar}`, props.problema.espacos[espaco].nome]))) : []));
const ondeE = (turma, lugar) => espacos.value.get(`${turma}:${lugar}`) ?? '';

/** Uma célula: posicao é o sítio na semana (0 a 35); lugar, o da turma (com o período oposto a partir de 36). */
function celula(bloco, d, h) {
  const posicao = d * TEMPOS + h;
  const lugar = bloco.desde + posicao;
  const chave = `${bloco.turno}:${posicao}`;
  if (ehTurma.value) {
    if (noOposto(lugar) && d > 4) return { lugar, posicao, chave, nada: true };
    const k = props.grelha[props.turma][lugar] ?? -1;
    if (k < 0) return { lugar, posicao, chave, vazio: true, texto: '', mais: noOposto(lugar) };
    const disciplina = actual.value.disciplinas[k];
    return { lugar, posicao, chave, turma: props.turma, disciplina, linha1: disciplina.nome, curto: disciplina.sigla,
      linha2: props.problema.professores[disciplina.professor].nome, fixa: Boolean(props.fixas[props.turma][lugar]), espaco: ondeE(props.turma, lugar),
      // Ao sábado, uma turma da tarde ou da noite tem as horas da manhã, diferentes das da linha
      hora: d === 5 && bloco.turno > 0 ? props.horas[0][h] : '' };
  }
  if (d === 5 && bloco.turno > 0) return { lugar, posicao, chave, nada: true };
  const aula = bloco.lugares[posicao];
  if (aula) {
    return { lugar: aula.lugar, posicao, chave, turma: aula.indice, disciplina: aula.disciplina, linha1: aula.turma, curto: aula.turma.split(' – ')[0], linha2: aula.disciplina.nome,
      fixa: Boolean(props.fixas[aula.indice][aula.lugar]), espaco: ondeE(aula.indice, aula.lugar) };
  }
  const doDia = bloco.lugares.slice(d * TEMPOS, (d + 1) * TEMPOS);
  const furo = doDia.slice(0, h).some(Boolean) && doDia.slice(h + 1).some(Boolean);
  return { lugar, posicao, chave, vazio: true, furo, texto: furo ? 'Furo' : props.problema.livre[props.professor][d] ? '' : 'Não pode' };
}
const cor = (c) => (c.disciplina.cor ? { background: c.disciplina.cor.fundo, color: c.disciplina.cor.texto } : null);

// ------------------------------------------------------------------ a aula que está na mão
const raiz = ref(null);
const pegada = ref(null);    // { turma, lugar, chave, nome }
const alvo = ref('');        // a chave do lugar por baixo do dedo ou do rato
const recusa = ref('');
const fantasma = ref(null);  // { x, y } enquanto se arrasta
const escolha = ref(null);   // { lugar, disciplina: índice ou '' }: a pôr uma aula no período oposto
watch(() => [props.turma, props.professor, props.grelha, parada.value], () => { largar(); escolha.value = null; });
watch(() => [props.turma, props.professor], () => { aberto.value = false; });
const { crescer } = useLupa(raiz, () => Boolean(fantasma.value));
// A aula em que se tocou fica grande enquanto está na mão: no telemóvel não há cursor
watch(() => (fantasma.value ? '' : pegada.value?.chave ?? ''), (chave) => crescer(chave ? raiz.value?.querySelector(`[data-chave="${chave}"]`)?.closest('td') ?? null : null), { flush: 'post' });

const celulas = computed(() => new Map(blocos.value.flatMap((b) => b.linhas.flat().map((c) => [c.chave, c]))));
// Na semana de um professor, uma aula do período oposto da turma continua no período oposto
const lugarPara = (c) => (ehTurma.value ? c.lugar : c.posicao + (noOposto(pegada.value.lugar) ? LUGARES : 0));
const mudancaPara = (c) => ({ turma: pegada.value.turma, de: pegada.value.lugar, para: lugarPara(c), professor: props.professor });
/** Por lugar, se pode receber a aula que está na mão. */
const destinos = computed(() => {
  const m = new Map();
  if (!pegada.value) return m;
  const { turno, sabado } = props.problema.turmas[pegada.value.turma];
  for (const b of blocos.value) {
    for (const c of b.linhas.flat()) {
      if (c.nada || c.chave === pegada.value.chave) continue;
      // Na semana de um professor, a aula não muda de turno (o sábado está no bloco da manhã)
      const doTurno = ehTurma.value || (noOposto(pegada.value.lugar) ? c.posicao < 30 && b.turno === turnoOposto(turno)
        : c.posicao >= 30 ? sabado : b.turno === turno);
      m.set(c.chave, doTurno ? destino(props.problema, props.grelha, mudancaPara(c)) : { estado: 'nao', motivo: 'Esta turma não tem aulas nesse turno.' });
    }
  }
  return m;
});
const estado = (c) => (pegada.value ? destinos.value.get(c.chave)?.estado ?? '' : '');
const dica = computed(() => {
  if (!pegada.value) return '';
  const d = destinos.value.get(alvo.value);
  if (d?.motivo) return d.estado === 'nao' ? `Não dá: ${d.motivo}` : `Pode, mas depois falta acertar: ${d.motivo}`;
  return recusa.value;
});

function pegar(c) {
  escolha.value = null;
  recusa.value = '';
  pegada.value = { turma: c.turma, lugar: c.lugar, chave: c.chave, fixa: c.fixa,
    nome: `${c.disciplina.nome}, ${props.problema.turmas[c.turma].designacao}, ${nomeDoLugar(c.lugar)}${c.espaco ? ` (${c.espaco})` : ''}` };
}
function largar() { pegada.value = null; alvo.value = ''; recusa.value = ''; fantasma.value = null; }
async function pousar(chave) {
  const d = destinos.value.get(chave);
  if (!d) { largar(); return; }
  if (d.estado === 'nao') { recusa.value = `Não dá: ${d.motivo}`; return; }
  const mudanca = mudancaPara(celulas.value.get(chave));
  largar();
  await semSaltar(() => emit('mover', mudanca));
}
/** Com uma mudança por gravar, a página por cima da tabela pode mudar de altura: a tabela fica onde estava no ecrã. */
async function semSaltar(fn) {
  const topo = raiz.value.getBoundingClientRect().top;
  fn();
  await nextTick();
  const salto = (raiz.value?.getBoundingClientRect().top ?? topo) - topo;
  if (salto) window.scrollBy({ top: salto, behavior: 'instant' }); // sem isto, deslizava devagar (Bootstrap)
}
function tocar(c) {
  if (ignorarClique) { ignorarClique = false; return; }
  if (pegada.value) pousar(c.chave); else if (!c.vazio) pegar(c);
}

function fixar() { emit('fixar', pegada.value.turma, pegada.value.lugar); largar(); }

// ------------------------------------------------------------------ pôr uma aula no período oposto (RF127)
const nomeOposto = computed(() => (oposto.value < 0 ? '' : NOMES_TURNOS[TURNOS[oposto.value]].toLowerCase()));
/** As disciplinas que ainda têm tempos no turno da turma. */
const disponiveis = computed(() => (ehTurma.value ? actual.value.disciplinas.map((d, k) => ({ k, nome: d.nome }))
  .filter(({ k }) => props.grelha[props.turma].some((x, l) => x === k && !noOposto(l))) : []));
const pedido = computed(() => ({ turma: props.turma, disciplina: escolha.value.disciplina, lugar: escolha.value.lugar }));
const impede = computed(() => (escolha.value && escolha.value.disciplina !== '' ? porNoOposto(props.problema, props.grelha, pedido.value).motivo : ''));
function abrirEscolha(c) { largar(); escolha.value = { lugar: c.lugar, disciplina: '' }; }
function por() { const p = pedido.value; escolha.value = null; semSaltar(() => emit('por', p)); }
/** Só as aulas postas à mão se tiram: a Educação Física do I e do II Ciclo é sempre no período oposto. */
const podeTirar = computed(() => noOposto(pegada.value.lugar) && !props.problema.turmas[pegada.value.turma].disciplinas[props.grelha[pegada.value.turma][pegada.value.lugar]].oposto);
function tirar() { const p = { turma: pegada.value.turma, lugar: pegada.value.lugar }; largar(); semSaltar(() => emit('tirar', p)); }
const titulo = computed(() => (ehTurma.value ? actual.value.designacao : props.problema.professores[props.professor].nome));

// Arrastar com eventos de ponteiro: o arrastar do próprio browser não serve no iPhone. O rato começa ao mexer; o dedo,
// depois de um toque demorado, para se poder continuar a deslizar a página por cima da tabela.
const DEMORA = 300, FOLGA = 6;
let gesto = null;            // { c, id, x, y, toque, espera, mexeu }
let ignorarClique = false;   // o clique que o browser envia no fim de um arrasto
function apontar(c, e) {
  ignorarClique = false;
  if (parada.value || c.vazio || e.button > 0 || gesto) return;
  gesto = { c, id: e.pointerId, x: e.clientX, y: e.clientY, toque: e.pointerType === 'touch' };
  if (gesto.toque) gesto.espera = setTimeout(() => comecar(gesto.x, gesto.y), DEMORA);
  window.addEventListener('pointermove', mexer);
  window.addEventListener('pointerup', soltar);
  window.addEventListener('pointercancel', desistir);
}
function comecar(x, y) { pegar(gesto.c); fantasma.value = { x, y }; }
function mexer(e) {
  if (!gesto || e.pointerId !== gesto.id) return;
  if (!fantasma.value) {
    if (Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) < FOLGA) return;
    if (gesto.toque) return fim(); // o dedo mexeu-se cedo: está a deslizar a página
    comecar(e.clientX, e.clientY);
  }
  gesto.mexeu = true;
  fantasma.value = { x: e.clientX, y: e.clientY };
  procurarAlvo();
  if (!rolar) rolar = requestAnimationFrame(deslizar);
}
function procurarAlvo() {
  alvo.value = document.elementFromPoint?.(fantasma.value.x, fantasma.value.y)?.closest('[data-chave]')?.dataset.chave ?? '';
}
// Com a aula junto à borda do ecrã, a página desliza até ao fim da tabela: o lugar novo pode estar fora do ecrã ou por baixo do cabeçalho
const BORDA = 48, PASSO = 12;
let rolar = 0;
function deslizar() {
  rolar = 0;
  if (!fantasma.value || !raiz.value) return;
  const { y } = fantasma.value;
  const quadro = raiz.value.getBoundingClientRect(), mao = raiz.value.firstElementChild.getBoundingClientRect();
  let passo = 0;
  if (mao.top > quadro.top + 2 && y < mao.bottom + BORDA) passo = -Math.min(PASSO, mao.top - quadro.top);
  else if (quadro.bottom > window.innerHeight && y > window.innerHeight - BORDA) passo = Math.min(PASSO, quadro.bottom - window.innerHeight);
  if (!passo) return;
  window.scrollBy({ top: passo, behavior: 'instant' });
  procurarAlvo();
  rolar = requestAnimationFrame(deslizar);
}
function soltar(e) {
  if (!gesto || e.pointerId !== gesto.id) return;
  const { mexeu } = gesto;
  const arrastou = Boolean(fantasma.value);
  const chave = alvo.value;
  fim();
  if (!arrastou) return;
  ignorarClique = true;
  setTimeout(() => { ignorarClique = false; }, 50);
  fantasma.value = null;
  alvo.value = '';
  // Um toque demorado sem sair do lugar vale como um toque: a aula continua na mão
  if (mexeu) pousar(chave);
}
function desistir() { fim(); largar(); }
function fim() {
  clearTimeout(gesto?.espera);
  cancelAnimationFrame(rolar);
  rolar = 0;
  gesto = null;
  window.removeEventListener('pointermove', mexer);
  window.removeEventListener('pointerup', soltar);
  window.removeEventListener('pointercancel', desistir);
}
const prenderPagina = (e) => { if (fantasma.value) e.preventDefault(); };
const tecla = (e) => { if (e.key !== 'Escape') return; escolha.value = null; if (pegada.value) desistir(); };
onMounted(() => { raiz.value.addEventListener('touchmove', prenderPagina, { passive: false }); window.addEventListener('keydown', tecla); });
onBeforeUnmount(() => { fim(); window.removeEventListener('keydown', tecla); });
</script>

<template>
  <section ref="raiz" class="quadro" aria-label="Horários">
    <header class="mao" :class="{ activa: pegada || escolha }" role="status" aria-live="polite" data-mao>
      <template v-if="pegada">
        <span class="texto"><strong>{{ pegada.nome }}.</strong> {{ dica || 'Escolha o lugar novo.' }}</span>
        <span class="botoes">
          <button v-if="podeTirar" type="button" class="btn btn-sm btn-warning" data-tirar @click="tirar">Tirar</button>
          <button type="button" class="btn btn-sm btn-light" data-fixar @click="fixar">{{ pegada.fixa ? 'Soltar' : 'Fixar aqui' }}</button>
          <button type="button" class="btn btn-sm btn-outline-light" data-largar @click="largar">Cancelar</button>
        </span>
      </template>
      <form v-else-if="escolha" class="escolha" data-escolha @submit.prevent="por">
        <label for="gh-disciplina" class="texto"><strong>{{ nomeDoLugar(escolha.lugar) }} ({{ nomeOposto }}).</strong> {{ impede && `Não dá: ${impede}` }}</label>
        <span class="botoes">
          <select id="gh-disciplina" v-model="escolha.disciplina" class="form-select form-select-sm" required>
            <option value="" disabled>Disciplina</option>
            <option v-for="d in disponiveis" :key="d.k" :value="d.k">{{ d.nome }}</option>
          </select>
          <button type="submit" class="btn btn-sm btn-warning" :disabled="escolha.disciplina === '' || Boolean(impede)" data-por>Pôr</button>
          <button type="button" class="btn btn-sm btn-outline-light" @click="escolha = null">Cancelar</button>
        </span>
      </form>
      <template v-else>
        <h2>Horários <small>{{ titulo }}{{ trancada ? ' (trancada)' : '' }}</small></h2>
        <span class="botoes">
          <slot name="parado" />
          <button v-if="ehTurma && !temOposto" type="button" class="btn btn-sm btn-outline-light" :aria-expanded="aberto" :disabled="parada" data-abrir-oposto
                  @click="aberto = !aberto">{{ aberto ? 'Fechar' : '+ Aula' }} {{ oposto === 0 ? 'de manhã' : 'à tarde' }}</button>
        </span>
      </template>
    </header>
    <div class="semana" :class="{ 'com-aula': pegada, arrasta: fantasma }">
      <table class="grelha-horario">
        <template v-for="b in blocos" :key="`${b.desde}:${b.turno}`">
          <thead>
            <tr v-if="b.desde" class="separa"><th :colspan="colunas.length + 1" scope="colgroup" data-oposto>Período oposto: {{ b.nome.toLowerCase() }}</th></tr>
            <tr>
              <th scope="col"><span :class="{ 'd-none d-md-inline': ehTurma }">{{ b.nome }}</span></th>
              <th v-for="c in colunas" :key="c.d" scope="col"><template v-if="b.desde ? c.d < 5 : c.d < 5 || ehTurma || b.turno === 0">
                <span class="d-none d-md-inline">{{ c.nome }}{{ c.d === 5 ? ' de manhã' : '' }}</span><span class="d-md-none">{{ c.nome.slice(0, 3) }}</span></template></th>
            </tr>
          </thead>
          <tbody :class="{ oposto: b.desde }">
            <tr v-for="(linha, h) in b.linhas" :key="h" :class="{ baixa: b.desde && !linha.some((c) => c.disciplina) }">
              <th scope="row">{{ h + 1 }}.º <span class="d-none d-md-inline">tempo</span>
                <small v-if="b.horas[h]" class="hora">{{ b.horas[h][0] }}<span class="d-none d-md-inline">–{{ b.horas[h][1] }}</span></small></th>
              <td v-for="c in linha" :key="c.lugar" :data-lupa="c.disciplina ? '' : null">
                <button v-if="!c.vazio && !c.nada" type="button" class="aula celula" :style="cor(c)" :disabled="parada"
                        :class="[estado(c), { fixa: c.fixa, pegada: pegada?.chave === c.chave, alvo: alvo === c.chave }]"
                        :aria-pressed="pegada?.chave === c.chave" :data-chave="c.chave" :data-lugar="c.lugar" :data-fixa="c.fixa || null"
                        :title="`${c.linha1}, ${c.linha2}${c.hora ? `, ${c.hora}` : ''}${c.espaco ? `, ${c.espaco}` : ''}${c.fixa ? ' (fixa)' : ''}`"
                        @click="tocar(c)" @pointerdown="apontar(c, $event)" @contextmenu="fantasma && $event.preventDefault()">
                  <strong><span class="d-none d-md-inline">{{ c.linha1 }}</span><span class="d-md-none">{{ c.curto }}</span></strong>
                  <small>{{ c.hora || c.linha2 }}</small>
                  <small v-if="c.espaco" class="onde">{{ c.espaco }}</small>
                </button>
                <button v-else-if="c.vazio && pegada" type="button" class="aula celula vazia" :class="[estado(c), { alvo: alvo === c.chave }]"
                        :data-chave="c.chave" :data-lugar="c.lugar" :aria-label="`Lugar vazio, ${nomeDoLugar(c.lugar)}`" @click="tocar(c)"><small>{{ c.texto }}</small></button>
                <button v-else-if="c.mais" type="button" class="aula celula vazia mais" :class="{ escolhida: escolha?.lugar === c.lugar }" :disabled="parada" :data-mais="c.lugar"
                        :aria-label="`Pôr uma aula: ${nomeDoLugar(c.lugar)}`" @click="abrirEscolha(c)">+</button>
                <div v-else-if="c.vazio" class="aula celula vazia" :class="{ furo: c.furo }"><small>{{ c.texto }}</small></div>
              </td>
            </tr>
          </tbody>
        </template>
      </table>
    </div>
    <div v-if="fantasma && pegada" class="aula fantasma" :style="{ ...cor(celulas.get(pegada.chave)), left: `${fantasma.x}px`, top: `${fantasma.y}px` }" aria-hidden="true">
      <strong>{{ celulas.get(pegada.chave).curto }}</strong><small>{{ celulas.get(pegada.chave).linha2 }}</small>
    </div>
  </section>
</template>

<style scoped>
.quadro { border-radius: 0.75rem; background: var(--bs-body-bg); border: 1px solid var(--bs-border-color); box-shadow: 0 0.5rem 1.5rem rgba(11, 45, 91, 0.14); }
/* O cabeçalho tem sempre a mesma altura: a tabela não salta quando se pega numa aula */
.mao {
  display: flex; justify-content: space-between; align-items: center; gap: 0.25rem 0.75rem; height: 4rem; padding: 0.5rem 1rem; overflow-y: auto;
  border-radius: 0.7rem 0.7rem 0 0; background: var(--ge-azul-profundo, #0b2d5b); color: #fff; font-size: 0.875rem;
}
/* Com uma aula na mão ou a escolher uma disciplina, fica à vista mesmo com a tabela a meio do ecrã */
.mao.activa { position: sticky; top: 0; z-index: 4; }
.mao h2 { margin: 0; font-size: 1.5rem; font-weight: 700; color: inherit; }
.mao h2 small { margin-left: 0.5rem; font-size: 1rem; font-weight: 400; color: inherit; opacity: 0.9; }
.botoes { display: flex; align-items: center; gap: 0.5rem; }
.mao .btn { white-space: nowrap; }
.escolha { display: flex; flex: 1 1 auto; justify-content: space-between; align-items: center; gap: 0.25rem 0.75rem; }
.escolha select { width: auto; max-width: 14rem; }
.texto::first-letter { text-transform: uppercase; }
.semana { overflow-x: auto; padding: 0.5rem 0.75rem 1rem; }
.grelha-horario { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 4px; }
.grelha-horario th { font-size: 0.8125rem; font-weight: 600; color: var(--bs-secondary-color); padding: 0.25rem; }
.grelha-horario thead th { font-size: 0.9375rem; text-align: center; }
.grelha-horario th:first-child { width: 5.5rem; text-align: left; }
.grelha-horario .separa th { padding-top: 1rem; text-align: left; color: var(--bs-body-color); border-bottom: 2px dashed var(--bs-border-color); }
.grelha-horario th.perto, .grelha-horario tbody tr:hover th { color: var(--bs-body-color); }
/* A aula sai da conta da altura da célula: pode crescer sem empurrar a tabela. Quanto cresce, ou cede à que cresceu, vem do useLupa */
.grelha-horario td { position: relative; height: 3.75rem; padding: 0; }
.grelha-horario .baixa td { height: 1.75rem; }
.hora { display: block; font-weight: 400; white-space: nowrap; }
.baixa .hora { display: none; }
.aula {
  display: block; width: 100%; height: 100%; padding: 0.4rem 0.55rem; overflow: hidden; text-align: left; line-height: 1.25;
  border: 0; border-radius: 0.5rem; background: var(--bs-primary-bg-subtle); color: var(--bs-body-color); font-size: 0.875rem;
}
td > .aula {
  position: absolute; top: var(--cima, 0px); left: var(--esquerda, 0px);
  width: calc(100% - var(--esquerda, 0px) - var(--direita, 0px)); height: calc(100% - var(--cima, 0px) - var(--baixo, 0px));
  padding-inline: calc(0.55rem - var(--aperta, 0px) / 2);
  transition: top 0.12s ease-out, left 0.12s ease-out, width 0.12s ease-out, height 0.12s ease-out, padding 0.12s ease-out, box-shadow 0.12s ease-out;
}
.grelha-horario th { transition: transform 0.12s ease-out, color 0.15s; }
button.aula { cursor: grab; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.aula strong, .aula small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
/* A que está debaixo do cursor, ou na mão, cresce e mostra o nome inteiro; as outras dão-lhe lugar e nenhuma fica tapada */
td.perto > .aula { box-shadow: 0 0.1rem 0.35rem rgba(0, 0, 0, 0.35); font-size: 0.9375rem; }
td.perto > .aula strong, td.perto > .aula small { white-space: normal; overflow-wrap: anywhere; }
/* O espaço da escola (RF132) só se lê na aula que cresceu: a tabela fica com a informação de sempre */
.aula .onde { display: none; }
td.perto > .aula .onde { display: block; font-style: italic; }
.aula.vazia { background: none; border: 1px dashed var(--bs-border-color); color: var(--bs-secondary-color); }
.aula.mais { cursor: pointer; padding: 0; text-align: center; font-size: 1rem; }
.aula.mais:hover, .aula.mais.escolhida { border-style: solid; border-color: var(--bs-primary); color: var(--bs-primary); background: var(--bs-primary-bg-subtle); }
.aula.furo { border-color: var(--bs-danger); color: var(--bs-danger); }
td > .aula.fixa { box-shadow: inset 0 0 0 3px currentColor; }
.aula:focus-visible { outline: 3px solid var(--ge-azul-marca); outline-offset: 1px; }
.arrasta, .arrasta button.aula { cursor: grabbing; }
.com-aula .aula.pode { outline: 3px solid var(--bs-success); outline-offset: -1px; }
.com-aula .aula.aviso { outline: 3px dashed var(--ge-amarelo); outline-offset: -1px; }
.com-aula .aula.nao { opacity: 0.25; }
.com-aula .aula.pegada { outline: 3px solid var(--bs-body-color); outline-offset: 1px; }
.com-aula .aula.alvo.pode, .com-aula .aula.alvo.aviso { outline-width: 6px; outline-offset: -4px; }
.fantasma {
  position: fixed; z-index: 1080; width: 7rem; height: 3.5rem; pointer-events: none; transform: translate(-50%, -115%) rotate(-2deg);
  box-shadow: 0 0.5rem 1rem rgba(0, 0, 0, 0.35);
}
@media (max-width: 767.98px) {
  .mao.activa { top: 5.1rem; } /* por baixo da barra da aplicação */
  .mao { height: 6.75rem; padding: 0.5rem 0.75rem; flex-direction: column; justify-content: center; align-items: flex-start; }
  .escolha { width: 100%; flex: none; flex-direction: column; align-items: flex-start; justify-content: center; }
  .escolha .botoes { width: 100%; }
  .escolha select { flex: 1 1 0; min-width: 0; max-width: none; }
  .mao h2 { font-size: 1.25rem; }
  .semana { padding: 0.25rem 0.25rem 0.75rem; }
  .grelha-horario { border-spacing: 2px; }
  .grelha-horario th { padding: 0.25rem 0.1rem; font-size: 0.75rem; }
  .grelha-horario thead th { font-size: 0.8125rem; }
  .grelha-horario th:first-child { width: 2.6rem; }
  .grelha-horario td { height: 3.5rem; }
  .aula, td.perto > .aula { font-size: 0.8125rem; }
  /* No telemóvel só cresce a aula que está na mão, e o nome inteiro e o espaço já estão no cabeçalho */
  td.perto > .aula strong, td.perto > .aula small { white-space: nowrap; }
  td.perto > .aula .onde { display: none; }
  .aula { padding: 0.3rem 0.2rem; border-radius: 0.375rem; }
  td > .aula { padding-inline: calc(0.2rem - var(--aperta, 0px) / 2); }
}
@media (prefers-reduced-motion: reduce) { td > .aula, .grelha-horario th { transition: none; } }
</style>
