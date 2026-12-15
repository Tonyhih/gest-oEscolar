<script setup>
import { computed, ref } from 'vue';
import { api } from '@/api/cliente.js';
import { usePedido } from '@/composables/usePedido.js';
import { corDisciplina, iniciais, primeiroNome } from '@/util/disciplinas.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import { vOnda } from '@/directivas/onda.js';

// Início do professor: quem é, os números do ano, atalhos e as disciplinas que lecciona.
const area = usePedido(() => api.get('/professores/eu'));
const a = computed(() => area.dados.value);

/** Um cartão por disciplina leccionada em cada turma. */
const aulas = computed(() => (a.value?.turmas ?? []).flatMap((t) => t.disciplinas.map((d) => ({ turma: t, disciplina: d }))));
const dirigidas = computed(() => (a.value?.turmas ?? []).filter((t) => t.ehDirectorTurma));

const secaoDisciplinas = ref(null);
const destacar = ref(false);
/** «Lançar notas» e «Presenças» levam às disciplinas, onde se escolhe a turma. */
function irParaDisciplinas() {
  secaoDisciplinas.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  destacar.value = false;
  requestAnimationFrame(() => { destacar.value = true; });
}

const atalhos = computed(() => [
  { chave: 'notas', titulo: 'Lançar notas', texto: 'AC, MAC e provas por disciplina', cor: 'disc-cor-0', accao: irParaDisciplinas },
  { chave: 'presencas', titulo: 'Presenças', texto: 'Marcar faltas da aula', cor: 'disc-cor-2', accao: irParaDisciplinas },
  { chave: 'mapa-geral', titulo: 'Mapa geral', texto: 'Todas as suas notas numa turma', cor: 'disc-cor-1', to: { name: 'mapa-geral' } },
  { chave: 'meu-horario', titulo: 'O meu horário', texto: 'Aulas da semana', cor: 'disc-cor-5', to: { name: 'meu-horario' } },
  ...(dirigidas.value.length
    ? [{ chave: 'conselho', titulo: 'Conselho de notas', texto: 'Turmas que dirige', cor: 'disc-cor-4', to: { name: 'direccao-turma' } }]
    : []),
  { chave: 'perfil', titulo: 'Perfil', texto: 'Os seus dados e palavra-passe', cor: 'disc-cor-3', to: { name: 'perfil' } },
]);

const linkNotas = (x) => (x.turma.avaliacao === 'descritiva'
  ? { name: 'descritiva', params: { id: x.turma.id } }
  : { name: 'notas', params: { id: x.turma.id, disciplina: x.disciplina.id } });
</script>

<template>
  <EstadoPedido :carregando="area.carregando.value" :erro="area.erro.value" @repetir="area.executar()">
    <template v-if="a">
      <!-- Quem sou -->
      <section class="cartao-azul mb-4">
        <div class="d-flex flex-wrap align-items-center gap-3 position-relative" style="z-index: 1">
          <span class="avatar-grande" aria-hidden="true">{{ iniciais(a.nome) }}</span>
          <div class="flex-grow-1 min-w-0">
            <p class="texto-suave small mb-1">Professor(a)<template v-if="a.escola"> · {{ a.escola.nome }}</template></p>
            <h1 class="h3 mb-2">Olá, {{ primeiroNome(a.nome) }}</h1>
            <div class="d-flex flex-wrap gap-2">
              <span v-if="a.numeroAgente" class="etiqueta-clara">N.º de agente {{ a.numeroAgente }}</span>
              <span v-if="dirigidas.length" class="etiqueta-clara">Director(a) de turma</span>
            </div>
          </div>
          <dl class="numeros mb-0">
            <div><dt>Turmas</dt><dd>{{ a.totais.turmas }}</dd></div>
            <div><dt>Disciplinas</dt><dd>{{ a.totais.disciplinas }}</dd></div>
            <div><dt>Alunos</dt><dd>{{ a.totais.alunos }}</dd></div>
          </dl>
        </div>
      </section>

      <div v-if="!a.temFicha" class="alert alert-warning">
        A sua ficha de professor ainda não foi criada. Peça à direcção da escola para a registar e atribuir as disciplinas.
      </div>

      <!-- Acesso rápido -->
      <h2 class="h5 mb-3">Acesso rápido</h2>
      <div class="atalhos mb-4">
        <component :is="t.to ? 'RouterLink' : 'button'" v-for="t in atalhos" :key="t.chave" v-onda
                   :to="t.to" :type="t.to ? undefined : 'button'" class="atalho" @click="t.accao?.()">
          <span class="atalho-icone" :class="t.cor"><IconeMenu :nome="t.chave" :tamanho="22" /></span>
          <span class="atalho-titulo">{{ t.titulo }}</span>
          <span class="atalho-texto">{{ t.texto }}</span>
        </component>
      </div>

      <!-- As minhas disciplinas -->
      <section ref="secaoDisciplinas" class="secao-disciplinas mb-4" :class="{ destacar }" @animationend="destacar = false">
        <div class="d-flex justify-content-between align-items-baseline mb-3">
          <h2 class="h5 mb-0">As minhas disciplinas</h2>
          <span class="small text-body-secondary">Ano lectivo activo</span>
        </div>
        <div v-if="aulas.length === 0" class="vazio text-body-secondary small">
          Ainda não tem disciplinas atribuídas neste ano lectivo.
        </div>
        <div v-else class="row g-3">
          <div v-for="x in aulas" :key="x.turma.id + x.disciplina.id" class="col-12 col-md-6 col-xxl-4">
            <article class="card h-100 cartao-disciplina">
              <div class="card-body d-flex gap-3">
                <span class="sigla-disciplina" :class="corDisciplina(x.disciplina.sigla)" aria-hidden="true">{{ x.disciplina.sigla }}</span>
                <div class="min-w-0">
                  <h3 class="h6 mb-1 text-truncate" :title="x.disciplina.nome">{{ x.disciplina.nome }}</h3>
                  <RouterLink :to="{ name: 'turma', params: { id: x.turma.id } }" class="fw-medium">{{ x.turma.designacao }}</RouterLink>
                  <div class="small text-body-secondary">{{ x.turma.totalAlunos }} alunos</div>
                </div>
              </div>
              <div class="card-footer bg-transparent d-flex gap-2">
                <RouterLink class="btn btn-sm btn-primary flex-fill" :to="linkNotas(x)">
                  {{ x.turma.avaliacao === 'descritiva' ? 'Avaliação descritiva' : 'Lançar notas' }}
                </RouterLink>
                <RouterLink class="btn btn-sm btn-outline-primary flex-fill"
                            :to="{ name: 'faltas', params: { id: x.turma.id }, query: { disciplina: x.disciplina.id } }">Faltas</RouterLink>
              </div>
            </article>
          </div>
        </div>
      </section>

      <!-- Turmas que dirige -->
      <section v-if="dirigidas.length" class="mb-2">
        <h2 class="h5 mb-3">Turmas que dirijo</h2>
        <div class="list-group shadow-sm">
          <div v-for="t in dirigidas" :key="t.id" class="list-group-item d-flex flex-wrap align-items-center justify-content-between gap-2">
            <span>
              <RouterLink :to="{ name: 'turma', params: { id: t.id } }" class="fw-semibold">{{ t.designacao }}</RouterLink>
              <span class="small text-body-secondary ms-2">{{ t.totalAlunos }} alunos</span>
            </span>
            <span class="d-flex gap-2">
              <RouterLink class="btn btn-sm btn-outline-primary" :to="{ name: 'faltas', params: { id: t.id } }">Faltas da turma</RouterLink>
              <RouterLink v-if="t.avaliacao === 'numerica'" class="btn btn-sm btn-outline-primary"
                          :to="{ name: 'conselho', params: { id: t.id } }">Conselho de notas</RouterLink>
            </span>
          </div>
        </div>
      </section>
    </template>
  </EstadoPedido>
</template>

<style scoped>
.min-w-0 { min-width: 0; }
.numeros { display: flex; gap: 0.5rem; }
.numeros > div {
  min-width: 5.5rem; padding: 0.6rem 0.9rem; border-radius: 0.75rem; text-align: center;
  background: rgba(255, 255, 255, 0.1); border: 1px solid rgba(255, 255, 255, 0.14);
}
.numeros dt { font-size: 0.75rem; font-weight: 500; color: #c9d5e8; }
.numeros dd { margin: 0; font-family: 'Plus Jakarta Sans', var(--bs-body-font-family); font-size: 1.6rem; font-weight: 800; line-height: 1.2; }
@media (max-width: 575.98px) { .numeros { width: 100%; } .numeros > div { flex: 1; min-width: 0; } }

.atalhos { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 0.75rem; }
.atalho {
  display: flex; flex-direction: column; align-items: flex-start; gap: 0.15rem; text-align: left;
  padding: 1rem; border-radius: 0.875rem; background: var(--bs-body-bg); border: 1px solid var(--ge-borda);
  color: var(--bs-body-color); text-decoration: none; font: inherit;
  transition: transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease;
}
.atalho:hover { transform: translateY(-2px); border-color: var(--bs-primary-border-subtle); box-shadow: 0 6px 18px rgba(16, 35, 58, 0.08); }
.atalho:active { transform: scale(0.98); }
.atalho-icone {
  display: inline-flex; align-items: center; justify-content: center; width: 2.5rem; height: 2.5rem; margin-bottom: 0.5rem;
  border-radius: 0.7rem; background: var(--disc-fundo); color: var(--disc-texto);
}
.atalho-titulo { font-weight: 600; }
.atalho-texto { font-size: 0.8125rem; color: var(--bs-secondary-color); line-height: 1.3; }

.cartao-disciplina { transition: box-shadow 0.15s ease, border-color 0.15s ease; }
.cartao-disciplina:hover { border-color: var(--bs-primary-border-subtle); box-shadow: 0 6px 18px rgba(16, 35, 58, 0.07); }
.vazio { padding: 1.25rem; border: 1px dashed var(--bs-border-color); border-radius: 0.875rem; text-align: center; }

.secao-disciplinas { scroll-margin-top: 1rem; border-radius: 1rem; }
.secao-disciplinas.destacar { animation: realce 1.4s ease; }
@keyframes realce {
  0%, 100% { box-shadow: 0 0 0 0 rgba(242, 179, 61, 0); }
  25% { box-shadow: 0 0 0 6px rgba(242, 179, 61, 0.45); }
}
@media (prefers-reduced-motion: reduce) {
  .atalho, .cartao-disciplina { transition: none; }
  .atalho:hover { transform: none; }
  .secao-disciplinas.destacar { animation: none; }
}
</style>
