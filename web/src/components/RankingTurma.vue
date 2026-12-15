<script setup>
import { computed, ref, watch } from 'vue';
import { api } from '@/api/cliente.js';
import { usePedido } from '@/composables/usePedido.js';
import { nota1 } from '@/util/formatar.js';
import { iniciais } from '@/util/disciplinas.js';
import EstadoPedido from '@/components/EstadoPedido.vue';

// Ranking da turma: os melhores alunos pela média das MT de todas as disciplinas no trimestre.
const props = defineProps({
  turma: { type: String, required: true },
  limite: { type: Number, default: 2 },
  // Na página do ranking completo não se mostra a ligação para ela própria
  completo: { type: Boolean, default: false },
  trimestreInicial: { type: Number, default: null },
});

const trimestre = ref(props.trimestreInicial);
const ranking = usePedido(() => api.get(`/turmas/${props.turma}/ranking`, trimestre.value ? { trimestre: trimestre.value } : {}));
const r = computed(() => ranking.dados.value);
watch(r, (v) => { if (v && trimestre.value === null) trimestre.value = v.trimestre; });
// Mudar o trimestre volta a pedir o ranking (a primeira escolha vem da resposta e não repete o pedido)
watch(trimestre, (n, antes) => { if (antes !== null || props.trimestreInicial) ranking.executar(); });

const lista = computed(() => (props.completo ? r.value?.alunos ?? [] : (r.value?.alunos ?? []).slice(0, props.limite)));
const MEDALHAS = { 1: 'ouro', 2: 'prata', 3: 'bronze' };
const negativa = (m) => r.value && m < r.value.minimaAprovacao;
</script>

<template>
  <section class="card shadow-sm ranking">
    <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
      <span class="d-inline-flex align-items-center gap-2">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
             stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8" /><path d="M12 17v4" /><path d="M7 4h10v5a5 5 0 0 1-10 0Z" />
          <path d="M17 5h3v2a3 3 0 0 1-3 3" /><path d="M7 5H4v2a3 3 0 0 0 3 3" /></svg>
        {{ completo ? 'Ranking da turma' : 'Ranking · melhores médias' }}
      </span>
      <div class="btn-group btn-group-sm" role="group" aria-label="Trimestre do ranking">
        <template v-for="n in 3" :key="n">
          <input :id="`rk-${turma}-${n}`" v-model="trimestre" class="btn-check" type="radio" :name="`rk-${turma}`" :value="n" />
          <label class="btn btn-outline-primary" :for="`rk-${turma}-${n}`">{{ n }}.º T</label>
        </template>
      </div>
    </div>
    <EstadoPedido :carregando="ranking.carregando.value" :erro="ranking.erro.value" :vazio="!!r && r.alunos.length === 0"
                  :texto-vazio="`Ainda não há médias no ${trimestre ?? 1}.º trimestre.`" @repetir="ranking.executar()">
      <ol v-if="r" class="list-unstyled mb-0 lista">
        <li v-for="x in lista" :key="x.aluno.id" class="item" :class="MEDALHAS[x.posicao]">
          <span class="posicao" :aria-label="`${x.posicao}.º lugar`">{{ x.posicao }}.º</span>
          <span class="avatar-aluno" aria-hidden="true">{{ iniciais(x.aluno.nome) }}</span>
          <span class="flex-grow-1 min-w-0">
            <span class="d-block fw-semibold nome">{{ x.aluno.nome }}</span>
            <span class="small text-body-secondary">{{ x.disciplinas }} {{ x.disciplinas === 1 ? 'disciplina' : 'disciplinas' }}</span>
          </span>
          <span class="media" :class="{ 'text-danger': negativa(x.media) }">
            {{ nota1(x.media) }}<span class="small text-body-secondary fw-normal">/{{ r.escalaMaxima }}</span>
          </span>
        </li>
      </ol>
    </EstadoPedido>
    <div v-if="!completo && r && r.alunos.length" class="card-footer bg-transparent d-flex justify-content-between align-items-center">
      <span class="small text-body-secondary">Média das MT de todas as disciplinas</span>
      <RouterLink class="btn btn-sm btn-outline-primary" :to="{ name: 'ranking', params: { id: turma }, query: { trimestre } }">
        Ver ranking completo
      </RouterLink>
    </div>
  </section>
</template>

<style scoped>
.min-w-0 { min-width: 0; }
.item { display: flex; align-items: center; gap: 0.85rem; padding: 0.85rem 1.25rem; border-top: 1px solid var(--ge-borda); }
.item:first-child { border-top: 0; }
.posicao { width: 2.2rem; flex: none; font-family: 'Plus Jakarta Sans', var(--bs-body-font-family); font-weight: 800; color: var(--bs-secondary-color); }
.avatar-aluno {
  display: inline-flex; align-items: center; justify-content: center; flex: none; width: 2.6rem; height: 2.6rem; border-radius: 50%;
  background: var(--bs-primary-bg-subtle); color: var(--ge-azul); font-weight: 700; font-size: 0.9rem;
}
.nome { line-height: 1.25; overflow-wrap: anywhere; }
@media (max-width: 575.98px) {
  .item { gap: 0.6rem; padding: 0.75rem 1rem; }
  .posicao { width: 1.8rem; }
  .avatar-aluno { width: 2.2rem; height: 2.2rem; font-size: 0.8rem; }
}
.media { font-family: 'Plus Jakarta Sans', var(--bs-body-font-family); font-weight: 800; font-size: 1.25rem; white-space: nowrap; }
/* Medalhas: ouro (amarelo lápis), prata e bronze */
.ouro { background: linear-gradient(90deg, rgba(242, 179, 61, 0.16), transparent 70%); }
.ouro .posicao { color: #b07a10; }
.ouro .avatar-aluno { background: var(--ge-amarelo); color: #16305a; box-shadow: 0 0 0 3px rgba(242, 179, 61, 0.3); }
.prata { background: linear-gradient(90deg, rgba(148, 163, 184, 0.16), transparent 70%); }
.prata .posicao { color: #64748b; }
.prata .avatar-aluno { background: #cbd5e1; color: #1e293b; box-shadow: 0 0 0 3px rgba(148, 163, 184, 0.3); }
.bronze .posicao { color: #9a5b2e; }
.bronze .avatar-aluno { background: #e8c3a3; color: #4a2a12; }
</style>
