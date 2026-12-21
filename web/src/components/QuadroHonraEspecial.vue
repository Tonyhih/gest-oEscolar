<script setup>
import { computed, watch } from 'vue';
import { api } from '@/api/cliente.js';
import { usePedido } from '@/composables/usePedido.js';
import { data as fData, nota1 } from '@/util/formatar.js';
import { textoPeriodo } from '@/util/quadroHonra.js';
import FotoAluno from '@/components/FotoAluno.vue';

// Portal: o quadro de honra especial que a escola publicou, com as fotografias dos alunos.
// Só aparece depois de a direcção ou a secretaria o publicarem.
const props = defineProps({
  aluno: { type: String, required: true },   // educando (ou o próprio aluno), para o acesso
  rotuloDestaque: { type: String, default: 'Educando' },
});
const base = computed(() => `/portal/alunos/${props.aluno}/quadro-honra-especial`);
const quadro = usePedido(() => api.get(base.value));
watch(base, () => quadro.executar());
const q = computed(() => quadro.dados.value);
const MEDALHAS = { 1: 'ouro', 2: 'prata', 3: 'bronze' };
</script>

<template>
  <section v-if="q?.publicado" class="card shadow-sm quadro-especial" aria-labelledby="t-quadro-especial" data-quadro-especial>
    <div class="card-header">
      <h3 id="t-quadro-especial" class="h6 mb-0">{{ q.titulo }}</h3>
      <span class="small text-body-secondary">Média de {{ q.limiar }} ou mais no {{ textoPeriodo(String(q.periodo)) }} · publicado a {{ fData(q.publicadoEm) }}</span>
    </div>
    <ul class="list-unstyled mb-0 grelha">
      <li v-for="x in q.alunos" :key="x.aluno.id" class="aluno" :class="[MEDALHAS[x.posicao], { meu: x.aluno.id === aluno }]">
        <FotoAluno :url="x.fotografia ? `${base}/fotografias/${x.aluno.id}` : ''" :nome="x.aluno.nome" :tamanho="72" />
        <span class="fw-semibold nome">{{ x.aluno.nome }}</span>
        <span v-if="x.aluno.id === aluno" class="badge text-bg-primary">{{ rotuloDestaque }}</span>
        <span class="small text-body-secondary">{{ x.posicao }}.º · {{ x.turma.designacao }}</span>
        <span class="media">{{ nota1(x.media) }}<span class="small text-body-secondary fw-normal">/{{ x.escalaMaxima }}</span></span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.grelha { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); gap: 0.75rem; padding: 1rem; }
.aluno {
  display: flex; flex-direction: column; align-items: center; gap: 0.3rem; text-align: center;
  padding: 0.85rem 0.5rem; border: 1px solid var(--ge-borda); border-radius: 0.75rem;
}
.nome { line-height: 1.2; overflow-wrap: anywhere; }
.media { font-weight: 800; font-size: 1.1rem; }
.meu { box-shadow: 0 0 0 2px var(--ge-azul-marca); }
.ouro { background: linear-gradient(180deg, rgba(239, 119, 22, 0.18), transparent 70%); }
.prata { background: linear-gradient(180deg, rgba(148, 163, 184, 0.18), transparent 70%); }
.bronze { background: linear-gradient(180deg, rgba(232, 195, 163, 0.3), transparent 70%); }
</style>
