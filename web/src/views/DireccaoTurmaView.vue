<script setup>
import { computed } from 'vue';
import { api } from '@/api/cliente.js';
import { usePedido } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { data } from '@/util/formatar.js';
import EstadoPedido from '@/components/EstadoPedido.vue';

// Painel do director de turma: as turmas que dirige, com o estado das publicações e do conselho de notas.
const auth = useAutenticacao();
const ESTADOS = {
  por_abrir: { texto: 'Conselho por realizar', classe: 'text-bg-secondary' },
  aberto: { texto: 'Conselho: acta aberta', classe: 'text-bg-warning' },
  fechado: { texto: 'Conselho: acta fechada', classe: 'text-bg-success' },
};

const turmas = usePedido(async () => {
  const ids = auth.utilizador?.turmasDirigidas ?? [];
  return Promise.all(ids.map(async (id) => {
    const t = await api.get(`/turmas/${id}`);
    const numerica = !t.avaliacao.avaliacaoQualitativa && !t.avaliacao.apenasEstagio;
    const conselho = numerica ? await api.get(`/turmas/${id}/conselho`) : null;
    return { ...t, numerica, conselho };
  }));
}, { inicial: [] });
const lista = computed(() => turmas.dados.value);
const resumo = (c) => {
  const r = { transita: 0, nao_transita: 0, pendente: 0 };
  for (const l of c?.linhas ?? []) r[l.situacao] += 1;
  return r;
};
</script>

<template>
  <h1 class="h4 mb-3">Direcção de turma</h1>
  <EstadoPedido :carregando="turmas.carregando.value" :erro="turmas.erro.value" :vazio="lista.length === 0"
                texto-vazio="Não é director(a) de nenhuma turma." @repetir="turmas.executar()">
    <div class="row g-3">
      <div v-for="t in lista" :key="t.id" class="col-12 col-lg-6">
        <div class="card shadow-sm h-100">
          <div class="card-body">
            <div class="d-flex justify-content-between align-items-start gap-2">
              <h2 class="h5 mb-1">{{ t.designacao }}</h2>
              <span v-if="t.conselho" class="badge" :class="ESTADOS[t.conselho.estado].classe">{{ ESTADOS[t.conselho.estado].texto }}</span>
            </div>
            <p class="small text-body-secondary mb-2">{{ t.alunos.length }} alunos · {{ t.sala ?? 'sem sala' }}
              <template v-if="t.conselho?.conselho"> · conselho a {{ data(t.conselho.conselho.data) }}</template></p>
            <p v-if="t.conselho" class="small mb-2">
              <template v-if="t.conselho.terceiroTrimestrePublicado">
                Situação final: <strong>{{ resumo(t.conselho).transita }}</strong> transitam,
                <strong>{{ resumo(t.conselho).nao_transita }}</strong> não transitam<template v-if="resumo(t.conselho).pendente">,
                  {{ resumo(t.conselho).pendente }} sem nota final</template> · {{ t.conselho.votos.length }} votos
              </template>
              <template v-else>O conselho de notas abre depois de publicado o 3.º trimestre.</template>
            </p>
            <div class="d-flex flex-wrap gap-2">
              <RouterLink class="btn btn-sm btn-outline-primary" :to="{ name: 'turma', params: { id: t.id } }">Turma</RouterLink>
              <RouterLink class="btn btn-sm btn-outline-primary" :to="{ name: 'pautas', params: { id: t.id } }">Pautas</RouterLink>
              <RouterLink class="btn btn-sm btn-outline-primary" :to="{ name: 'faltas', params: { id: t.id } }">Faltas</RouterLink>
              <RouterLink v-if="t.numerica" class="btn btn-sm btn-primary" :to="{ name: 'conselho', params: { id: t.id } }">Conselho de notas</RouterLink>
            </div>
            <!-- As fichas dos alunos ficam aqui: a página da turma mostra ao professor só o ranking -->
            <details class="mt-3 fichas">
              <summary class="small fw-semibold">Fichas dos alunos ({{ t.alunos.length }})</summary>
              <ol class="small mb-0 mt-2 ps-3">
                <li v-for="a in t.alunos" :key="a.id">
                  <RouterLink :to="{ name: 'aluno', params: { id: a.id } }">{{ a.nome }}</RouterLink>
                  <span class="text-body-secondary ms-1">{{ a.numeroProcesso }}</span>
                </li>
              </ol>
            </details>
          </div>
        </div>
      </div>
    </div>
  </EstadoPedido>
</template>

<style scoped>
.fichas summary { cursor: pointer; color: var(--ge-azul); }
.fichas li { padding: 0.15rem 0; }
</style>
