<script setup>
import { computed } from 'vue';
import { DIAS, NOMES_TURNOS, TEMPOS, TURNOS, semanaDoProfessor } from '@/dominio/horario/problema.js';

// A semana de uma turma ou de um professor (RF119): seis tempos por dia; o sábado é sempre de manhã.
// Na turma, tocar numa aula fixa-a (ou solta-a); no professor, a tabela é só para ver.
const props = defineProps({
  problema: { type: Object, required: true },
  grelha: { type: Array, required: true },
  fixas: { type: Array, required: true },
  horas: { type: Array, required: true },     // por turno, as horas dos seis tempos («7h30–8h15»)
  turma: { type: Number, default: -1 },       // índice da turma, ou -1
  professor: { type: Number, default: -1 },   // índice do professor, ou -1
  bloqueada: { type: Boolean, default: false },
});
const emit = defineEmits(['fixar']);

const ehTurma = computed(() => props.turma >= 0);
const actual = computed(() => props.problema.turmas[props.turma]);
const colunas = computed(() => DIAS.map((nome, d) => ({ nome, d })).filter(({ d }) => d < 5
  || (ehTurma.value ? actual.value.sabado : props.problema.turmas.some((t) => t.sabado))));
const cor = (d) => (d.fimDoDia === 'nunca' ? 'nunca' : d.fimDoDia === 'evitar' ? 'evitar' : '');

const blocos = computed(() => (ehTurma.value ? [{ turno: actual.value.turno }] : semanaDoProfessor(props.problema, props.grelha, props.professor))
  .map((b) => ({ ...b, nome: NOMES_TURNOS[TURNOS[b.turno]], horas: props.horas[b.turno].map((h) => h.split('–')), linhas: Array.from({ length: TEMPOS }, (_, h) => colunas.value.map(({ d }) => celula(b, d, h))) })));

function celula(bloco, d, h) {
  const lugar = d * TEMPOS + h;
  if (ehTurma.value) {
    const k = props.grelha[props.turma][lugar];
    if (k < 0) return { lugar, vazio: true, texto: '' };
    const disciplina = actual.value.disciplinas[k];
    return { lugar, disciplina, classe: cor(disciplina), linha1: disciplina.nome, curto: disciplina.sigla,
      linha2: props.problema.professores[disciplina.professor].nome, fixa: Boolean(props.fixas[props.turma][lugar]),
      // Ao sábado, uma turma da tarde ou da noite tem as horas da manhã, diferentes das da linha
      hora: d === 5 && bloco.turno > 0 ? props.horas[0][h] : '' };
  }
  if (d === 5 && bloco.turno > 0) return { lugar, nada: true };
  const aula = bloco.lugares[lugar];
  if (aula) return { lugar, disciplina: aula.disciplina, classe: cor(aula.disciplina), linha1: aula.turma, curto: aula.turma.split(' – ')[0], linha2: aula.disciplina.nome };
  const doDia = bloco.lugares.slice(d * TEMPOS, (d + 1) * TEMPOS);
  const furo = doDia.slice(0, h).some(Boolean) && doDia.slice(h + 1).some(Boolean);
  return { lugar, vazio: true, furo, texto: furo ? 'Furo' : props.problema.livre[props.professor][d] ? '' : 'Não pode' };
}
</script>

<template>
  <div class="semana">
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
              <button v-if="ehTurma && !c.vazio" type="button" class="aula" :class="[c.classe, { fixa: c.fixa }]" :aria-pressed="c.fixa" :disabled="bloqueada"
                      :title="`${c.linha1}, ${c.linha2}${c.hora ? `, ${c.hora}` : ''}${c.fixa ? ' (fixa)' : ''}`" :data-lugar="c.lugar" @click="emit('fixar', c.lugar)">
                <strong><span class="d-none d-md-inline">{{ c.linha1 }}</span><span class="d-md-none">{{ c.curto }}</span></strong>
                <small>{{ c.hora || c.linha2 }}</small>
              </button>
              <div v-else-if="!c.vazio && !c.nada" class="aula" :class="c.classe">
                <strong><span class="d-none d-md-inline">{{ c.linha1 }}</span><span class="d-md-none">{{ c.curto }}</span></strong>
                <small>{{ c.linha2 }}</small>
              </div>
              <div v-else-if="c.vazio" class="aula vazia" :class="{ furo: c.furo }"><small>{{ c.texto }}</small></div>
            </td>
          </tr>
        </tbody>
      </template>
    </table>
  </div>
</template>

<style scoped>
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
.aula strong, .aula small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.aula.nunca { background: var(--ge-azul-escuro); color: #fff; }
.aula.evitar { background: var(--ge-amarelo); color: #16233a; }
.aula.vazia { background: none; border: 1px dashed var(--bs-border-color); color: var(--bs-secondary-color); }
.aula.furo { border-color: var(--bs-danger); color: var(--bs-danger); }
.aula.fixa { box-shadow: inset 0 0 0 3px var(--bs-body-color); }
button.aula:focus-visible { outline: 3px solid var(--ge-azul-marca); outline-offset: 1px; }
@media (max-width: 767.98px) {
  .grelha-horario { border-spacing: 2px; }
  .grelha-horario th { padding: 0.25rem 0.1rem; font-size: 0.75rem; }
  .grelha-horario th:first-child { width: 2.6rem; }
  .aula { padding: 0.3rem 0.2rem; font-size: 0.8125rem; }
}
</style>
