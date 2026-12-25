<script setup>
import { computed, ref } from 'vue';
import { conselho as recursoConselho } from '@/api/recursos/conselho.js';
import { useAccao } from '@/composables/usePedido.js';
import { data as dataCurta, dataHora } from '@/util/formatar.js';
import IconeMenu from '@/components/IconeMenu.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

// O acesso mestre do director de turma no dia do conselho: a direcção pedagógica liberta-o ou retira-o; o director
// de turma vê se já o tem. Quem decide é sempre a API.
const props = defineProps({
  /** O painel do conselho (GET /turmas/:id/conselho) */
  conselho: { type: Object, required: true },
  directorDeTurma: { type: Boolean, default: false },
});
const emit = defineEmits(['mudou']);
const accao = useAccao();
const acesso = computed(() => props.conselho.acessoMestre ?? {});
const fechado = computed(() => props.conselho.estado === 'fechado');
const dia = ref(props.conselho.acessoMestre?.hoje ?? '');
const quem = computed(() => (acesso.value.libertadoPor ? ` por ${acesso.value.libertadoPor}, ${dataHora(acesso.value.libertadoEm)}` : ''));
const diaTexto = (d) => (d === acesso.value.hoje ? 'hoje' : `a ${dataCurta(d)}`);

async function libertar() {
  const r = await accao.correr(() => recursoConselho.libertar(props.conselho.turma.id, { dia: dia.value }), `Acesso libertado para ${dataCurta(dia.value)}.`);
  if (r) emit('mudou', r);
}
async function retirar() {
  const r = await accao.correr(() => recursoConselho.retirarLibertacao(props.conselho.turma.id), 'Acesso retirado. O que já foi gravado fica.');
  if (r) emit('mudou', r);
}
</script>

<template>
  <!-- Direcção pedagógica -->
  <section v-if="conselho.podeLibertar && !fechado" class="card card-body shadow-sm mb-3" aria-labelledby="acesso-dt">
    <h2 id="acesso-dt" class="h6 d-flex align-items-center gap-2"><IconeMenu nome="mestre" /> Acesso do director de turma</h2>
    <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
    <p v-if="acesso.dia" class="mb-2" role="status">
      <strong v-if="acesso.activo">Libertado para hoje</strong><strong v-else>Libertado para {{ dataCurta(acesso.dia) }}</strong>{{ quem }}.</p>
    <p class="small text-body-secondary">Nesse dia, {{ conselho.turma.directorTurma ?? 'o director de turma' }} pode votar e alterar as notas de todas as
      disciplinas desta turma, até a acta fechar. Nos outros dias, só consulta.</p>
    <p v-if="!conselho.terceiroTrimestrePublicado" class="mb-0">Pode libertar depois de publicadas as notas do 3.º trimestre.</p>
    <form v-else class="d-flex flex-wrap align-items-end gap-2" @submit.prevent="libertar">
      <div><label class="form-label small" for="acesso-dia">Dia do conselho</label>
        <input id="acesso-dia" v-model="dia" type="date" class="form-control" :min="acesso.hoje" required /></div>
      <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">{{ acesso.dia ? 'Mudar o dia' : 'Libertar acesso' }}</button>
      <button v-if="acesso.dia" type="button" class="btn btn-outline-danger" :disabled="accao.ocupado.value" @click="retirar">Retirar</button>
    </form>
  </section>

  <!-- Director de turma -->
  <div v-else-if="directorDeTurma && !fechado" class="alert d-flex align-items-start gap-2 py-2" role="status"
       :class="acesso.activo ? 'alert-success' : 'alert-secondary'" data-acesso-dt>
    <IconeMenu :nome="acesso.activo ? 'mestre' : 'cadeado'" class="flex-shrink-0 mt-1" />
    <span v-if="acesso.activo"><strong>Acesso mestre activo hoje.</strong> Pode votar e alterar as notas de todas as disciplinas desta turma. Tudo fica na auditoria.</span>
    <span v-else><strong>Só para consulta.</strong>
      <template v-if="acesso.dia && acesso.dia > acesso.hoje"> O seu acesso fica activo {{ diaTexto(acesso.dia) }}.</template>
      <template v-else> Pode votar e alterar notas no dia do conselho, depois de o director ou o subdirector pedagógico libertar o acesso.</template></span>
  </div>
</template>
