<script setup>
import { computed, ref } from 'vue';
import { useLupa } from '@/composables/useLupa.js';
import IconeMenu from '@/components/IconeMenu.vue';

// O horário da semana só para ver (RF120), de uma turma ou de um professor: no telemóvel, um dia de cada vez, a começar
// pelo de hoje; nos ecrãs largos, a semana inteira. O horário vem da API já em blocos (um por turno). Uma aula no campo, no
// laboratório ou noutro espaço da escola diz onde é (RF132).
const props = defineProps({ horario: { type: Object, required: true } }); // { dias, blocos: [{ turno, horas, linhas, tempos? }] }
// tempos: na semana de uma turma, o bloco do período oposto só traz os tempos com aulas, com os seus números
const raiz = ref(null);
useLupa(raiz);
const nomeDo = (b) => (b.tempos ? `Período oposto: ${b.turno.toLowerCase()}` : b.turno);

const NOMES = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const dias = computed(() => NOMES.slice(0, props.horario.dias));
const hoje = new Date().getDay() - 1; // -1 ao domingo
const dia = ref(hoje >= 0 && hoje < props.horario.dias ? hoje : 0);
// A cor da disciplina (RF125); um horário guardado para ver sem internet pode ainda não a trazer
const estilo = (c) => (c?.cor ? { background: c.cor.fundo, color: c.cor.texto } : null);
const doDia = computed(() => props.horario.blocos
  .map((b) => ({ turno: b.turno, aulas: b.linhas.map((l, h) => ({ hora: b.horas?.[h], ...l[dia.value], tempo: b.tempos?.[h] ?? h + 1 })).filter((a) => a.linha1) }))
  .filter((b) => b.aulas.length));
</script>

<template>
  <div class="d-md-none" data-dia>
    <div class="dias mb-3" role="group" aria-label="Dia da semana">
      <button v-for="(nome, d) in dias" :key="nome" type="button" class="btn btn-sm" :class="d === dia ? 'btn-primary' : 'btn-outline-primary'"
              :aria-pressed="d === dia" :aria-label="d === hoje ? `${nome}, hoje` : nome" @click="dia = d">{{ nome.slice(0, 3) }}</button>
    </div>
    <h2 class="h6">{{ dias[dia] }}{{ dia === hoje ? ', hoje' : '' }}</h2>
    <template v-for="b in doDia" :key="b.turno">
      <h3 v-if="horario.blocos.length > 1" class="small text-body-secondary mb-1">{{ nomeDo(b) }}</h3>
      <ul class="list-group mb-3">
        <li v-for="a in b.aulas" :key="a.tempo" class="list-group-item d-flex gap-3">
          <span class="tempo">{{ a.tempo }}.º tempo<small v-if="a.hora">{{ a.hora }}</small></span>
          <span class="min-w-0" :class="{ colorida: a.cor }" :style="estilo(a)"><strong class="d-block">{{ a.linha1 }}</strong><span class="small" :class="{ 'text-body-secondary': !a.cor }">{{ a.linha2 }}</span><span v-if="a.espaco" class="onde small"><IconeMenu nome="local" :tamanho="14" />{{ a.espaco }}</span></span>
        </li>
      </ul>
    </template>
    <p v-if="!doDia.length" class="text-body-secondary">Sem aulas neste dia.</p>
  </div>

  <div ref="raiz" class="d-none d-md-block semana" data-semana>
    <table v-for="b in horario.blocos" :key="b.turno" class="mb-3">
      <caption v-if="horario.blocos.length > 1">{{ nomeDo(b) }}</caption>
      <thead>
        <tr><th scope="col"><span class="visually-hidden">Tempo</span></th>
          <th v-for="(_, d) in b.linhas[0]" :key="d" scope="col" :class="{ hoje: d === hoje }">{{ dias[d] }}{{ d === 5 ? ' de manhã' : '' }}</th></tr>
      </thead>
      <tbody>
        <tr v-for="(linha, h) in b.linhas" :key="h">
          <th scope="row">{{ b.tempos?.[h] ?? h + 1 }}.º tempo<small v-if="b.horas">{{ b.horas[h] }}</small></th>
          <td v-for="(c, d) in linha" :key="d" :class="{ cheia: c }" :style="estilo(c)" :data-lupa="c ? '' : null">
            <template v-if="c"><strong>{{ c.linha1 }}</strong><small>{{ c.linha2 }}</small><small v-if="c.espaco" class="onde"><IconeMenu nome="local" :tamanho="12" />{{ c.espaco }}</small><small v-if="c.hora">{{ c.hora }}</small></template>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.dias { display: flex; }
.dias .btn { flex: 1 1 0; padding-left: 0; padding-right: 0; margin-right: 0.35rem; }
.dias .btn:last-child { margin-right: 0; }
.tempo { flex: none; min-width: 5.5rem; white-space: nowrap; font-weight: 600; color: var(--bs-primary); }
.min-w-0 { min-width: 0; }
.colorida { flex: 1 1 auto; padding: 0.35rem 0.6rem; border-radius: 0.375rem; }
.semana { overflow-x: auto; padding: 0.5rem 0.75rem; margin: 0 -0.75rem; }
table { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 3px; }
caption { caption-side: top; padding: 0 0.25rem; font-weight: 600; color: var(--bs-body-color); }
th { font-size: 0.8125rem; font-weight: 600; color: var(--bs-secondary-color); padding: 0.25rem; }
th.hoje { color: var(--bs-primary); box-shadow: inset 0 -3px 0 var(--ge-amarelo); }
th:first-child { width: 5rem; }
td { height: 3.25rem; padding: 0.35rem 0.5rem; border-radius: 0.375rem; border: 1px dashed var(--bs-border-color); line-height: 1.25; font-size: 0.875rem; overflow-wrap: break-word; }
td.cheia { position: relative; background: var(--bs-primary-bg-subtle); border-color: transparent; transform: scale(var(--escala, 1)); transition: transform 0.12s ease-out; }
td.perto { z-index: 2; box-shadow: 0 0.4rem 1rem rgba(0, 0, 0, 0.35); }
.tempo small, th small { display: block; font-weight: 400; color: var(--bs-secondary-color); white-space: nowrap; }
td strong, td small { display: block; }
.onde, td small.onde { display: flex; align-items: center; gap: 0.25rem; min-width: 0; font-style: italic; }
.onde svg { flex: none; }
</style>
