<script setup>
import { computed, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { useDadosPortal } from '@/composables/useDadosPortal.js';
import { TURNOS } from '@/util/formatar.js';
import { iniciaisNome } from '@/util/portal.js';
import { TEXTO_AVALIACAO } from '@/util/menu.js';
import EstadoPedido from '@/components/EstadoPedido.vue';

// Portal do encarregado de educação e do aluno: só o que a escola já publicou.
// Esta página é a moldura de todas as do portal: a escolha do educando, o cabeçalho do aluno e a página do menu
// (Início com gráficos e ranking, Notas, Faltas, Propinas, Provas, Quadro de honra, Avisos e Contactos).
const auth = useAutenticacao();
const route = useRoute();
const { portal, r, ehAluno } = useDadosPortal();

portal.preparar(auth.utilizador?.id ?? null);
portal.carregarEducandos(typeof route.query.aluno === 'string' ? route.query.aluno : undefined);
portal.carregarAvisos();
portal.carregarComunicados();
watch(() => auth.utilizador?.id, (id) => {
  portal.preparar(id ?? null);
  if (id) { portal.carregarEducandos(); portal.carregarAvisos(); portal.carregarComunicados(); }
});

const titulo = computed(() => {
  if (route.name === 'portal') return ehAluno.value ? 'O meu portal' : 'Os meus educandos';
  if (route.name === 'portal-notas') return TEXTO_AVALIACAO[r.value?.tipo] ?? 'Notas';
  return route.meta.titulo;
});
</script>

<template>
  <h1 class="h4 mb-3">{{ titulo }}</h1>

  <EstadoPedido :carregando="portal.carregandoEducandos && !portal.educandosCarregados" :erro="portal.erroEducandos"
                :vazio="portal.educandosCarregados && portal.educandos.length === 0"
                :texto-vazio="ehAluno ? 'A tua conta ainda não está ligada à tua ficha. Fala com a secretaria da escola.' : 'Ainda não há alunos ligados a esta conta. Fale com a secretaria da escola.'"
                @repetir="portal.carregarEducandos()">
    <!-- Escolha do educando (vale para todas as páginas do portal) -->
    <div v-if="portal.educandos.length > 1" class="educandos mb-3" role="group" aria-label="Educando">
      <button v-for="a in portal.educandos" :key="a.id" type="button" class="educando" :class="{ activo: portal.escolhido === a.id }"
              :aria-pressed="portal.escolhido === a.id" @click="portal.escolher(a.id)">
        <span class="avatar">{{ iniciaisNome(a.nome) }}</span><span>{{ a.nome }}</span>
      </button>
    </div>

    <EstadoPedido :carregando="portal.carregandoResumo && !r" :erro="portal.erroResumo" @repetir="portal.carregarResumo()">
      <template v-if="r">
        <!-- Cabeçalho do aluno -->
        <header class="cabecalho card shadow-sm mb-3">
          <div class="card-body d-flex align-items-center gap-3 py-2">
            <span class="avatar grande" aria-hidden="true">{{ iniciaisNome(r.aluno.nome) }}</span>
            <div class="flex-grow-1 min-w-0">
              <h2 class="h6 mb-0">{{ r.aluno.nome }}</h2>
              <p v-if="!r.matricula" class="text-body-secondary small mb-0">Sem matrícula activa.</p>
              <p v-else class="text-body-secondary small mb-0">
                {{ r.matricula.turma }} · {{ TURNOS[r.matricula.turno] }} · {{ r.matricula.anoLectivo }} · processo {{ r.aluno.numeroProcesso }}
                <template v-if="r.matricula.directorTurma"><span class="d-none d-md-inline"> · </span><br class="d-md-none" />Director(a) de turma: {{ r.matricula.directorTurma }}</template>
              </p>
            </div>
          </div>
        </header>

        <RouterView v-if="r.matricula" :key="portal.escolhido" />
      </template>
    </EstadoPedido>
  </EstadoPedido>
</template>

<style scoped>
.avatar {
  display: inline-flex; align-items: center; justify-content: center; flex: none; width: 2rem; height: 2rem; border-radius: 50%;
  background: var(--ge-azul); color: #fff; font-weight: 700; font-size: 0.8rem;
}
.avatar.grande { width: 2.75rem; height: 2.75rem; font-size: 1rem; }
.educandos { display: flex; gap: 0.5rem; overflow-x: auto; scrollbar-width: none; }
.educando {
  display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.35rem 0.9rem 0.35rem 0.35rem; border-radius: 2rem;
  border: 1px solid var(--ge-borda); background: var(--bs-body-bg); white-space: nowrap; font-weight: 500;
}
.educando.activo { border-color: var(--ge-azul); background: #eef3fa; box-shadow: inset 0 0 0 1px var(--ge-azul); }
.educando:not(.activo) .avatar { background: #e3f2fd; color: var(--bs-primary); }
.min-w-0 { min-width: 0; }
</style>
