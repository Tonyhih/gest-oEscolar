<script setup>
import { computed, ref } from 'vue';
import { api } from '@/api/cliente.js';
import { usePedido } from '@/composables/usePedido.js';
import { dataHora } from '@/util/formatar.js';
import { agruparAvisos } from '@/util/portal.js';

// Avisos do portal: notas publicadas, faltas, faltas vermelhas, propinas e recibos.
// As propinas em atraso por ler juntam-se num só aviso; cada aviso leva ao separador certo.
const props = defineProps({ aluno: { type: String, default: '' } });
const emit = defineEmits(['abrir']);

const avisos = usePedido(() => api.get('/portal/avisos'), { inicial: { naoLidos: 0, avisos: [] } });
const verTodos = ref(false);
const doAluno = computed(() => avisos.dados.value.avisos.filter((a) => !props.aluno || a.alunoId === props.aluno));
const naoLidos = computed(() => doAluno.value.filter((a) => !a.lido).length);
const agrupados = computed(() => agruparAvisos(doAluno.value));
const visiveis = computed(() => (verTodos.value ? agrupados.value : agrupados.value.slice(0, 4)));
const TIPOS = {
  notas_publicadas: { texto: 'Notas', classe: 'text-bg-success', separador: 'notas' },
  faltas_injustificadas: { texto: 'Faltas', classe: 'text-bg-warning', separador: 'faltas' },
  falta_disciplinar: { texto: 'Falta vermelha', classe: 'text-bg-danger', separador: 'faltas' },
  propina_atraso: { texto: 'Propina', classe: 'text-bg-warning', separador: 'propinas' },
  recibo: { texto: 'Recibo', classe: 'text-bg-primary', separador: 'propinas' },
};
async function lido(ids) {
  try { avisos.dados.value = await api.post('/portal/avisos/lidos', { avisos: ids }); } catch { /* volta a tentar na próxima abertura */ }
}
function ver(a) {
  if (!a.lido) lido(a.ids);
  emit('abrir', TIPOS[a.tipo].separador);
}
</script>

<template>
  <section class="card shadow-sm" aria-labelledby="t-avisos">
    <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
      <h2 id="t-avisos" class="h6 mb-0">
        Avisos <span v-if="naoLidos" class="badge rounded-pill text-bg-danger">{{ naoLidos }} por ler</span>
      </h2>
      <button v-if="naoLidos" type="button" class="btn btn-sm btn-outline-secondary" @click="lido(doAluno.filter((a) => !a.lido).map((a) => a.id))">
        Marcar todos como lidos</button>
    </div>
    <ul class="list-group list-group-flush">
      <li v-for="a in visiveis" :key="a.ids.join()" class="list-group-item" :class="{ 'bg-body-tertiary': a.lido }">
        <div class="d-flex flex-wrap justify-content-between gap-2">
          <span>
            <span class="badge me-1" :class="TIPOS[a.tipo].classe">{{ TIPOS[a.tipo].texto }}</span>
            <strong :class="{ 'fw-normal': a.lido }">{{ a.titulo }}</strong>
          </span>
          <span class="small text-body-secondary">{{ dataHora(a.criadoEm) }}</span>
        </div>
        <div class="small mt-1">{{ a.mensagem }}</div>
        <div class="d-flex gap-3 mt-1">
          <button type="button" class="btn btn-sm btn-link p-0" @click="ver(a)">Ver</button>
          <button v-if="!a.lido" type="button" class="btn btn-sm btn-link p-0 text-body-secondary" @click="lido(a.ids)">Marcar como lido</button>
        </div>
      </li>
      <li v-if="!agrupados.length" class="list-group-item small text-body-secondary">
        {{ avisos.carregando.value ? 'A carregar…' : 'Sem avisos. Quando a escola publicar notas ou houver faltas, aparecem aqui.' }}
      </li>
    </ul>
    <div v-if="agrupados.length > 4" class="card-footer">
      <button type="button" class="btn btn-sm btn-link p-0" @click="verTodos = !verTodos">
        {{ verTodos ? 'Mostrar só os recentes' : `Ver todos (${agrupados.length})` }}
      </button>
    </div>
  </section>
</template>
