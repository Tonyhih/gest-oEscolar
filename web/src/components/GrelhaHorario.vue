<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { DIAS, NOMES_TURNOS, TEMPOS, TURNOS, semanaDoProfessor } from '@/dominio/horario/problema.js';
import { destino, nomeDoLugar } from '@/dominio/horario/mover.js';

// A semana de uma turma ou de um professor (RF119): seis tempos por dia; o sábado é sempre de manhã.
// Uma aula muda-se a arrastar (no telemóvel, depois de um toque demorado) ou a tocar nela e depois no lugar novo (RF124).
// Com uma aula na mão, cada lugar mostra logo se a pode receber.
const props = defineProps({
  problema: { type: Object, required: true },
  grelha: { type: Array, required: true },
  fixas: { type: Array, required: true },
  horas: { type: Array, required: true },     // por turno, as horas dos seis tempos («7h30–8h15»)
  turma: { type: Number, default: -1 },       // índice da turma, ou -1
  professor: { type: Number, default: -1 },   // índice do professor, ou -1
  bloqueada: { type: Boolean, default: false },
});
const emit = defineEmits(['fixar', 'mover']);

const ehTurma = computed(() => props.turma >= 0);
const actual = computed(() => props.problema.turmas[props.turma]);
const colunas = computed(() => DIAS.map((nome, d) => ({ nome, d })).filter(({ d }) => d < 5
  || (ehTurma.value ? actual.value.sabado : props.problema.turmas.some((t) => t.sabado))));

const blocos = computed(() => (ehTurma.value ? [{ turno: actual.value.turno }] : semanaDoProfessor(props.problema, props.grelha, props.professor))
  .map((b) => ({ ...b, nome: NOMES_TURNOS[TURNOS[b.turno]], horas: props.horas[b.turno].map((h) => h.split('–')), linhas: Array.from({ length: TEMPOS }, (_, h) => colunas.value.map(({ d }) => celula(b, d, h))) })));

function celula(bloco, d, h) {
  const lugar = d * TEMPOS + h;
  const chave = `${bloco.turno}:${lugar}`;
  if (ehTurma.value) {
    const k = props.grelha[props.turma][lugar];
    if (k < 0) return { lugar, chave, vazio: true, texto: '' };
    const disciplina = actual.value.disciplinas[k];
    return { lugar, chave, turma: props.turma, disciplina, linha1: disciplina.nome, curto: disciplina.sigla,
      linha2: props.problema.professores[disciplina.professor].nome, fixa: Boolean(props.fixas[props.turma][lugar]),
      // Ao sábado, uma turma da tarde ou da noite tem as horas da manhã, diferentes das da linha
      hora: d === 5 && bloco.turno > 0 ? props.horas[0][h] : '' };
  }
  if (d === 5 && bloco.turno > 0) return { lugar, chave, nada: true };
  const aula = bloco.lugares[lugar];
  if (aula) {
    return { lugar, chave, turma: aula.indice, disciplina: aula.disciplina, linha1: aula.turma, curto: aula.turma.split(' – ')[0], linha2: aula.disciplina.nome,
      fixa: Boolean(props.fixas[aula.indice][lugar]) };
  }
  const doDia = bloco.lugares.slice(d * TEMPOS, (d + 1) * TEMPOS);
  const furo = doDia.slice(0, h).some(Boolean) && doDia.slice(h + 1).some(Boolean);
  return { lugar, chave, vazio: true, furo, texto: furo ? 'Furo' : props.problema.livre[props.professor][d] ? '' : 'Não pode' };
}
const cor = (c) => (c.disciplina.cor ? { background: c.disciplina.cor.fundo, color: c.disciplina.cor.texto } : null);

// ------------------------------------------------------------------ a aula que está na mão
const raiz = ref(null);
const pegada = ref(null);    // { turma, lugar, chave, nome }
const alvo = ref('');        // a chave do lugar por baixo do dedo ou do rato
const recusa = ref('');
const fantasma = ref(null);  // { x, y } enquanto se arrasta
watch(() => [props.turma, props.professor, props.grelha, props.bloqueada], () => largar());

const celulas = computed(() => new Map(blocos.value.flatMap((b) => b.linhas.flat().map((c) => [c.chave, c]))));
const mudancaPara = (lugar) => ({ turma: pegada.value.turma, de: pegada.value.lugar, para: lugar, professor: props.professor });
/** Por lugar, se pode receber a aula que está na mão. */
const destinos = computed(() => {
  const m = new Map();
  if (!pegada.value) return m;
  const { turno, sabado } = props.problema.turmas[pegada.value.turma];
  for (const b of blocos.value) {
    for (const c of b.linhas.flat()) {
      if (c.nada || c.chave === pegada.value.chave) continue;
      // Na semana de um professor, a aula não muda de turno (o sábado está no bloco da manhã)
      const doTurno = ehTurma.value || (c.lugar >= 30 ? sabado : b.turno === turno);
      m.set(c.chave, doTurno ? destino(props.problema, props.grelha, mudancaPara(c.lugar)) : { estado: 'nao', motivo: 'Esta turma não tem aulas nesse turno.' });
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
  recusa.value = '';
  pegada.value = { turma: c.turma, lugar: c.lugar, chave: c.chave, fixa: c.fixa,
    nome: `${c.disciplina.nome}, ${props.problema.turmas[c.turma].designacao}, ${nomeDoLugar(c.lugar)}` };
}
function largar() { pegada.value = null; alvo.value = ''; recusa.value = ''; fantasma.value = null; }
async function pousar(chave) {
  const d = destinos.value.get(chave);
  if (!d) { largar(); return; }
  if (d.estado === 'nao') { recusa.value = `Não dá: ${d.motivo}`; return; }
  const mudanca = mudancaPara(celulas.value.get(chave).lugar);
  largar();
  // Com uma mudança por gravar, a página por cima da tabela muda de altura: a tabela fica onde estava no ecrã
  const topo = raiz.value.getBoundingClientRect().top;
  emit('mover', mudanca);
  await nextTick();
  const salto = (raiz.value?.getBoundingClientRect().top ?? topo) - topo;
  if (salto) window.scrollBy({ top: salto, behavior: 'instant' }); // sem isto, deslizava devagar (Bootstrap)
}
function tocar(c) {
  if (ignorarClique) { ignorarClique = false; return; }
  if (pegada.value) pousar(c.chave); else if (!c.vazio) pegar(c);
}
function fixar() { emit('fixar', pegada.value.turma, pegada.value.lugar); largar(); }

// Arrastar com eventos de ponteiro: o arrastar do próprio browser não serve no iPhone. O rato começa ao mexer; o dedo,
// depois de um toque demorado, para se poder continuar a deslizar a página por cima da tabela.
const DEMORA = 300, FOLGA = 6;
let gesto = null;            // { c, id, x, y, toque, espera, mexeu }
let ignorarClique = false;   // o clique que o browser envia no fim de um arrasto
function apontar(c, e) {
  ignorarClique = false;
  if (props.bloqueada || c.vazio || e.button > 0 || gesto) return;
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
  alvo.value = document.elementFromPoint?.(e.clientX, e.clientY)?.closest('[data-chave]')?.dataset.chave ?? '';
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
  gesto = null;
  window.removeEventListener('pointermove', mexer);
  window.removeEventListener('pointerup', soltar);
  window.removeEventListener('pointercancel', desistir);
}
const prenderPagina = (e) => { if (fantasma.value) e.preventDefault(); };
const tecla = (e) => { if (e.key === 'Escape' && pegada.value) desistir(); };
onMounted(() => { raiz.value.addEventListener('touchmove', prenderPagina, { passive: false }); window.addEventListener('keydown', tecla); });
onBeforeUnmount(() => { fim(); window.removeEventListener('keydown', tecla); });
</script>

<template>
  <div ref="raiz">
    <div class="mao small" role="status" aria-live="polite" data-mao>
      <template v-if="pegada">
        <span><strong>{{ pegada.nome }}.</strong> <span :class="{ 'text-danger-emphasis': dica }">{{ dica || 'Escolha o lugar novo.' }}</span></span>
        <span class="d-flex gap-2">
          <button type="button" class="btn btn-sm btn-outline-primary" data-fixar @click="fixar">{{ pegada.fixa ? 'Soltar' : 'Fixar aqui' }}</button>
          <button type="button" class="btn btn-sm btn-outline-secondary" data-largar @click="largar">Cancelar</button>
        </span>
      </template>
      <slot v-else-if="$slots.parado" name="parado" />
      <span v-else class="text-body-secondary">Arraste uma aula para outro lugar, ou toque nela e depois no lugar novo.<span class="d-md-none"> Para arrastar, mantenha o dedo na aula.</span></span>
    </div>
    <div class="semana" :class="{ 'com-aula': pegada, arrasta: fantasma }">
      <table class="grelha-horario">
        <template v-for="b in blocos" :key="b.turno">
          <thead>
            <tr>
              <th scope="col"><span :class="{ 'd-none d-md-inline': ehTurma }">{{ b.nome }}</span></th>
              <th v-for="c in colunas" :key="c.d" scope="col"><template v-if="c.d < 5 || ehTurma || b.turno === 0">
                <span class="d-none d-md-inline">{{ c.nome }}{{ c.d === 5 ? ' de manhã' : '' }}</span><span class="d-md-none">{{ c.nome.slice(0, 3) }}</span></template></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(linha, h) in b.linhas" :key="h">
              <th scope="row">{{ h + 1 }}.º <span class="d-none d-md-inline">tempo</span>
                <small v-if="b.horas[h]" class="hora">{{ b.horas[h][0] }}<span class="d-none d-md-inline">–{{ b.horas[h][1] }}</span></small></th>
              <td v-for="c in linha" :key="c.lugar">
                <button v-if="!c.vazio && !c.nada" type="button" class="aula" :style="cor(c)" :disabled="bloqueada"
                        :class="[estado(c), { fixa: c.fixa, pegada: pegada?.chave === c.chave, alvo: alvo === c.chave }]"
                        :aria-pressed="pegada?.chave === c.chave" :data-chave="c.chave" :data-lugar="c.lugar" :data-fixa="c.fixa || null"
                        :title="`${c.linha1}, ${c.linha2}${c.hora ? `, ${c.hora}` : ''}${c.fixa ? ' (fixa)' : ''}`"
                        @click="tocar(c)" @pointerdown="apontar(c, $event)" @contextmenu="fantasma && $event.preventDefault()">
                  <strong><span class="d-none d-md-inline">{{ c.linha1 }}</span><span class="d-md-none">{{ c.curto }}</span></strong>
                  <small>{{ c.hora || c.linha2 }}</small>
                </button>
                <button v-else-if="c.vazio && pegada" type="button" class="aula vazia" :class="[estado(c), { alvo: alvo === c.chave }]"
                        :data-chave="c.chave" :data-lugar="c.lugar" :aria-label="`Lugar vazio, ${nomeDoLugar(c.lugar)}`" @click="tocar(c)"><small>{{ c.texto }}</small></button>
                <div v-else-if="c.vazio" class="aula vazia" :class="{ furo: c.furo }"><small>{{ c.texto }}</small></div>
              </td>
            </tr>
          </tbody>
        </template>
      </table>
    </div>
    <div v-if="fantasma && pegada" class="aula fantasma" :style="{ ...cor(celulas.get(pegada.chave)), left: `${fantasma.x}px`, top: `${fantasma.y}px` }" aria-hidden="true">
      <strong>{{ celulas.get(pegada.chave).curto }}</strong><small>{{ celulas.get(pegada.chave).linha2 }}</small>
    </div>
  </div>
</template>

<style scoped>
/* A altura fica reservada: a tabela não salta quando se pega numa aula */
.mao { display: flex; justify-content: space-between; align-items: center; gap: 0.25rem 0.75rem; height: 3.25rem; margin-bottom: 0.25rem; overflow-y: auto; }
.mao .btn { white-space: nowrap; }
.semana { overflow-x: auto; }
.grelha-horario { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 3px; }
.grelha-horario th { font-size: 0.8125rem; font-weight: 600; color: var(--bs-secondary-color); padding: 0.25rem; }
.grelha-horario th:first-child { width: 5rem; }
.grelha-horario td { padding: 0; }
.hora { display: block; font-weight: 400; white-space: nowrap; }
.aula {
  display: block; width: 100%; height: 3.5rem; padding: 0.35rem 0.5rem; overflow: hidden; text-align: left; line-height: 1.25;
  border: 0; border-radius: 0.375rem; background: var(--bs-primary-bg-subtle); color: var(--bs-body-color); font-size: 0.875rem;
}
button.aula { cursor: grab; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.aula strong, .aula small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.aula.vazia { background: none; border: 1px dashed var(--bs-border-color); color: var(--bs-secondary-color); }
.aula.furo { border-color: var(--bs-danger); color: var(--bs-danger); }
.aula.fixa { box-shadow: inset 0 0 0 3px currentColor; }
button.aula:focus-visible { outline: 3px solid var(--ge-azul-marca); outline-offset: 1px; }
.arrasta, .arrasta button.aula { cursor: grabbing; }
.com-aula .aula.pode { outline: 3px solid var(--bs-success); outline-offset: -1px; }
.com-aula .aula.aviso { outline: 3px dashed var(--ge-amarelo); outline-offset: -1px; }
.com-aula .aula.nao { opacity: 0.25; }
.com-aula .aula.pegada { outline: 3px solid var(--bs-body-color); outline-offset: 1px; }
.com-aula .aula.alvo.pode, .com-aula .aula.alvo.aviso { outline-width: 6px; }
.fantasma {
  position: fixed; z-index: 1080; width: 7rem; pointer-events: none; transform: translate(-50%, -115%) rotate(-2deg);
  box-shadow: 0 0.5rem 1rem rgba(0, 0, 0, 0.35);
}
@media (max-width: 767.98px) {
  .mao { height: 7.25rem; flex-direction: column; justify-content: flex-start; align-items: flex-start; }
  .grelha-horario { border-spacing: 2px; }
  .grelha-horario th { padding: 0.25rem 0.1rem; font-size: 0.75rem; }
  .grelha-horario th:first-child { width: 2.6rem; }
  .aula { padding: 0.3rem 0.2rem; font-size: 0.8125rem; }
}
</style>
