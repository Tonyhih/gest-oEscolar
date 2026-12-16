<script setup>
import { computed } from 'vue';
import { api } from '@/api/cliente.js';
import { usePedido } from '@/composables/usePedido.js';
import { atrasosPorProfessor, ligacaoWhatsApp, mensagemProfessor, nivelPercentagem, textoPrazo } from '@/util/direccao.js';
import EstadoPedido from '@/components/EstadoPedido.vue';

// Início da direcção pedagógica (subdirector pedagógico e director): o lançamento do trimestre em curso,
// o aproveitamento por classe e os alunos em risco, com ligações para o acompanhamento.
const pedido = usePedido(() => api.get('/acompanhamento'));
const a = computed(() => pedido.dados.value);
const prazo = computed(() => textoPrazo(a.value?.lancamento?.prazo, a.value?.lancamento?.diasParaFechar));
const professores = computed(() => atrasosPorProfessor(a.value?.lancamento?.linhas).slice(0, 4));
const lembrete = (g) => ligacaoWhatsApp(g.telefoneNormalizado, mensagemProfessor(g, a.value.trimestre, a.value.lancamento.prazo));
const riscoPorTurma = computed(() => {
  const m = new Map();
  for (const r of a.value?.emRisco ?? []) m.set(r.turma.designacao, (m.get(r.turma.designacao) ?? 0) + 1);
  return [...m].sort((x, y) => y[1] - x[1]).slice(0, 4);
});
const CORES = { bom: 'bg-success', medio: 'bg-warning', fraco: 'bg-danger', neutro: 'bg-secondary' };
const ir = (separador) => ({ name: 'acompanhamento', query: { separador, trimestre: a.value?.trimestre } });
</script>

<template>
  <section class="mb-4" aria-labelledby="titulo-pedagogico">
    <h2 id="titulo-pedagogico" class="h5 mb-3">Acompanhamento pedagógico<template v-if="a?.trimestre"> · {{ a.trimestre }}.º trimestre</template></h2>
    <EstadoPedido :carregando="pedido.carregando.value" :erro="pedido.erro.value" @repetir="pedido.executar()">
      <div v-if="a?.anoLectivo" class="row g-3">
        <!-- Lançamento -->
        <div class="col-12 col-xl-5">
          <div class="card h-100" data-cartao="lancamento">
            <div class="card-body">
              <div class="d-flex justify-content-between align-items-start gap-2">
                <div>
                  <div class="small text-body-secondary">Notas lançadas</div>
                  <div class="valor">{{ a.lancamento.percentagem ?? 0 }} %</div>
                </div>
                <span v-if="prazo.texto" class="badge prazo" :class="`prazo-${prazo.nivel}`">{{ prazo.texto }}</span>
              </div>
              <div class="progress my-2" role="progressbar" aria-label="Notas lançadas" :aria-valuenow="a.lancamento.percentagem ?? 0" aria-valuemin="0" aria-valuemax="100" style="height: 0.45rem">
                <div class="progress-bar" :class="CORES[nivelPercentagem(a.lancamento.percentagem)]" :style="{ width: `${a.lancamento.percentagem ?? 0}%` }"></div>
              </div>
              <p class="small text-body-secondary mb-2">
                {{ a.lancamento.disciplinasEmAtraso }} disciplina{{ a.lancamento.disciplinasEmAtraso === 1 ? '' : 's' }} em atraso ·
                {{ a.lancamento.turmasPublicadas }}/{{ a.lancamento.turmas }} turmas publicaram
              </p>
              <ul v-if="professores.length" class="list-unstyled mb-0 d-grid gap-1">
                <li v-for="g in professores" :key="g.nome ?? 'sem'" class="d-flex align-items-center gap-2 small">
                  <span class="flex-grow-1 text-truncate">{{ g.nome ?? 'Sem professor atribuído' }}</span>
                  <span class="badge text-bg-warning">{{ g.emFalta }}</span>
                  <a v-if="lembrete(g)" class="btn btn-sm btn-outline-success py-0" :href="lembrete(g)" target="_blank" rel="noopener" :aria-label="`Lembrar ${g.nome} por WhatsApp`">WhatsApp</a>
                </li>
              </ul>
              <p v-else class="small text-success mb-0">Nenhum professor com notas em atraso.</p>
            </div>
            <div class="card-footer bg-transparent"><RouterLink :to="ir('lancamento')" class="small fw-semibold">Ver o lançamento de cada turma</RouterLink></div>
          </div>
        </div>
        <!-- Aproveitamento -->
        <div class="col-12 col-md-6 col-xl-4">
          <div class="card h-100" data-cartao="aproveitamento">
            <div class="card-body">
              <div class="small text-body-secondary">Positivas na escola</div>
              <div class="valor">{{ a.aproveitamento.escola.percentagem ?? '—' }}{{ a.aproveitamento.escola.percentagem === null ? '' : ' %' }}</div>
              <ul class="list-unstyled mb-0 mt-2 d-grid gap-2">
                <li v-for="k in a.aproveitamento.classes" :key="k.codigo" class="small">
                  <div class="d-flex justify-content-between"><span>{{ k.designacao }}</span><span class="fw-semibold">{{ k.percentagem ?? '—' }}{{ k.percentagem === null ? '' : ' %' }}</span></div>
                  <div class="progress" role="progressbar" :aria-label="`Positivas na ${k.designacao}`" :aria-valuenow="k.percentagem ?? 0" aria-valuemin="0" aria-valuemax="100" style="height: 0.3rem">
                    <div class="progress-bar" :class="CORES[nivelPercentagem(k.percentagem)]" :style="{ width: `${k.percentagem ?? 0}%` }"></div>
                  </div>
                </li>
                <li v-if="!a.aproveitamento.classes.length" class="small text-body-secondary">Ainda sem médias lançadas.</li>
              </ul>
            </div>
            <div class="card-footer bg-transparent"><RouterLink :to="ir('aproveitamento')" class="small fw-semibold">Ver por disciplina e imprimir</RouterLink></div>
          </div>
        </div>
        <!-- Em risco -->
        <div class="col-12 col-md-6 col-xl-3">
          <div class="card h-100" data-cartao="risco">
            <div class="card-body">
              <div class="small text-body-secondary">Alunos em risco</div>
              <div class="valor" :class="{ 'text-danger': a.emRisco.length }">{{ a.emRisco.length }}</div>
              <ul class="list-unstyled mb-0 mt-2 d-grid gap-1">
                <li v-for="[turma, n] in riscoPorTurma" :key="turma" class="d-flex justify-content-between small"><span>{{ turma }}</span><span class="fw-semibold">{{ n }}</span></li>
              </ul>
            </div>
            <div class="card-footer bg-transparent"><RouterLink :to="ir('risco')" class="small fw-semibold">Ver os alunos e os motivos</RouterLink></div>
          </div>
        </div>
      </div>
    </EstadoPedido>
  </section>
</template>

<style scoped>
.valor { font-family: 'Plus Jakarta Sans', var(--bs-body-font-family); font-size: 1.6rem; font-weight: 800; line-height: 1.2; }
.prazo { font-weight: 600; white-space: normal; text-align: right; }
.prazo-normal { background: var(--bs-secondary-bg); color: var(--bs-secondary-color); }
.prazo-breve { background: var(--bs-warning-bg-subtle); color: var(--bs-warning-text-emphasis); }
.prazo-urgente { background: var(--bs-danger-bg-subtle); color: var(--bs-danger-text-emphasis); }
.prazo-fechado { background: var(--bs-secondary-bg); color: var(--bs-secondary-color); }
</style>
