<script setup>
import { computed, reactive, ref } from 'vue';
import { api } from '@/api/cliente.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { pautas } from '@/api/recursos/notas.js';
import { usePedido } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import ExcelTurmaInteira from '@/components/ExcelTurmaInteira.vue';

// Botão mestre do director: abre e altera as notas de qualquer turma e disciplina da escola. As mini-pautas,
// as pautas e o mapa geral são calculados a partir dessas notas. Nos trimestres fechados ou já publicados,
// cada alteração pede uma justificação, que fica na auditoria.
const auth = useAutenticacao();
const turmas = usePedido(() => recursoTurmas.listar(), { inicial: [] });
const pesquisa = ref('');
const lista = computed(() => {
  const q = pesquisa.value.trim().toLowerCase();
  return turmas.dados.value.filter((t) => !q || t.designacao.toLowerCase().includes(q));
});

// Disciplinas do plano de cada turma (todas, mesmo as que ainda não têm professor), carregadas ao abrir
const aberta = ref(null);
const disciplinas = reactive({});
const erros = reactive({});
async function abrir(t) {
  aberta.value = aberta.value === t.id ? null : t.id;
  if (aberta.value && !disciplinas[t.id] && !t.avaliacao.avaliacaoQualitativa && !t.avaliacao.apenasEstagio) {
    try {
      disciplinas[t.id] = (await pautas.trimestral(t.id, 1)).disciplinas;
      erros[t.id] = null;
    } catch (e) { erros[t.id] = e.message; }
  }
}
</script>

<template>
  <section class="mestre-topo card shadow-sm mb-3" :class="{ activo: auth.mestre }">
    <div class="card-body d-flex flex-wrap align-items-center gap-3">
      <span class="mestre-icone" aria-hidden="true"><IconeMenu nome="mestre" :tamanho="28" /></span>
      <div class="flex-grow-1 min-w-0">
        <h1 class="h4 mb-1">Acesso mestre</h1>
        <p class="mb-0 small text-body-secondary">
          Abre e altera as notas de todas as turmas e disciplinas da escola; as mini-pautas, as pautas e o mapa geral
          actualizam-se com elas. Nos trimestres fechados ou publicados, cada alteração pede uma justificação, que fica na
          <RouterLink :to="{ name: 'auditoria' }">auditoria</RouterLink>.
        </p>
      </div>
      <div class="form-check form-switch fs-5 mb-0">
        <input id="mestre-activo" class="form-check-input" type="checkbox" role="switch" :checked="auth.mestre"
               @change="auth.definirMestre($event.target.checked)" />
        <label class="form-check-label fs-6 fw-semibold" for="mestre-activo">{{ auth.mestre ? 'Activo' : 'Desligado' }}</label>
      </div>
    </div>
  </section>

  <div class="d-flex flex-wrap gap-2 align-items-center mb-2">
    <h2 class="h6 mb-0 me-auto">Turmas do ano lectivo</h2>
    <input v-model="pesquisa" type="search" class="form-control form-control-sm w-auto" placeholder="Procurar turma"
           aria-label="Procurar turma" />
  </div>
  <EstadoPedido :carregando="turmas.carregando.value" :erro="turmas.erro.value" :vazio="lista.length === 0"
                texto-vazio="Sem turmas." @repetir="turmas.executar()">
    <ul class="list-group shadow-sm">
      <li v-for="t in lista" :key="t.id" class="list-group-item">
        <div class="d-flex flex-wrap align-items-center gap-2">
          <button type="button" class="btn btn-link p-0 text-start fw-semibold text-decoration-none flex-grow-1"
                  :aria-expanded="aberta === t.id" :aria-controls="`mestre-${t.id}`" @click="abrir(t)">
            {{ t.designacao }}
            <span class="small text-body-secondary fw-normal ms-1">· {{ t.totalAlunos }} alunos</span>
          </button>
          <RouterLink class="btn btn-sm btn-outline-secondary" :to="{ name: 'pautas', params: { id: t.id } }">Pautas</RouterLink>
          <RouterLink v-if="!t.avaliacao.avaliacaoQualitativa && !t.avaliacao.apenasEstagio" class="btn btn-sm btn-outline-secondary"
                      :to="{ name: 'mapa-turma', params: { id: t.id } }">Mapa geral</RouterLink>
          <button type="button" class="btn btn-sm btn-primary" :aria-expanded="aberta === t.id" @click="abrir(t)">
            {{ aberta === t.id ? 'Fechar' : 'Notas' }}
          </button>
        </div>
        <div v-if="aberta === t.id" :id="`mestre-${t.id}`" class="mt-2">
          <RouterLink v-if="t.avaliacao.avaliacaoQualitativa" class="btn btn-sm btn-outline-primary"
                      :to="{ name: 'descritiva', params: { id: t.id } }">Avaliação descritiva</RouterLink>
          <RouterLink v-else-if="t.avaliacao.apenasEstagio" class="btn btn-sm btn-outline-primary" :to="{ name: 'estagios' }">Estágio e TFC</RouterLink>
          <p v-else-if="erros[t.id]" class="text-danger small mb-0">{{ erros[t.id] }}</p>
          <div v-else-if="!disciplinas[t.id]" class="spinner-border spinner-border-sm text-primary" role="status"><span class="visually-hidden">A carregar</span></div>
          <div v-else class="d-flex flex-wrap gap-2" role="group" :aria-label="`Disciplinas de ${t.designacao}`">
            <RouterLink v-for="d in disciplinas[t.id]" :key="d.id" class="btn btn-sm btn-outline-primary"
                        :title="d.nome" :to="{ name: 'notas', params: { id: t.id, disciplina: d.id }, query: { sigla: d.sigla, nome: d.nome } }">
              {{ d.sigla }}
            </RouterLink>
          </div>
          <!-- Todas as disciplinas da turma num só Excel, gravadas de uma vez -->
          <ExcelTurmaInteira v-if="auth.mestre && disciplinas[t.id]?.length && !t.avaliacao.avaliacaoQualitativa && !t.avaliacao.apenasEstagio"
                             :turma="t" :disciplinas="disciplinas[t.id]" />
        </div>
      </li>
    </ul>
  </EstadoPedido>
</template>

<style scoped>
.mestre-topo { border-left: 4px solid var(--bs-secondary-border-subtle); }
.mestre-topo.activo { border-left-color: var(--bs-warning); background: var(--bs-warning-bg-subtle); }
.mestre-icone {
  display: inline-grid; place-items: center; width: 3rem; height: 3rem; border-radius: 0.75rem;
  background: var(--bs-warning-bg-subtle); color: var(--bs-warning-text-emphasis);
}
.activo .mestre-icone { background: var(--bs-warning); color: #000; }
</style>
