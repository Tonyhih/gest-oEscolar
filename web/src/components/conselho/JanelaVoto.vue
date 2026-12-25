<script setup>
import { computed, ref } from 'vue';
import JanelaModal from '@/components/JanelaModal.vue';

// Votar a nota de um aluno no conselho. O valor não se escreve: é o que falta à média final para a nota mínima.
const props = defineProps({
  /** { aluno, disciplina, calculada, votos, acrescimo, justificacao } */
  voto: { type: Object, required: true },
  minima: { type: Number, required: true },
  ocupado: { type: Boolean, default: false },
  erro: { type: Object, default: null },
});
const emit = defineEmits(['gravar', 'fechar']);
const justificacao = ref(props.voto.justificacao ?? '');
const valores = computed(() => props.minima - props.voto.calculada);
</script>

<template>
  <JanelaModal aberta titulo="Voto do conselho" @fechar="emit('fechar')">
    <form @submit.prevent="emit('gravar', { valores, justificacao: justificacao.trim() })">
      <p class="mb-2"><strong>{{ voto.aluno }}</strong> · {{ voto.disciplina }}</p>
      <dl class="contas-voto">
        <div><dt>Média final</dt><dd class="negativa">{{ voto.calculada }}</dd></div>
        <span aria-hidden="true">+</span>
        <div><dt>Voto</dt><dd class="text-primary">{{ valores }}</dd></div>
        <span aria-hidden="true">=</span>
        <div><dt>Final</dt><dd>{{ minima }}</dd></div>
      </dl>
      <p class="small text-body-secondary">O sistema calcula quanto somar às avaliações contínuas (AV) para a média chegar a {{ minima }}.
        As notas do professor ficam guardadas e as provas não mudam.
        <template v-if="voto.acrescimo"> Neste voto, cada AV subiu {{ String(voto.acrescimo).replace('.', ',') }} valores, sem passar o máximo da escala.</template></p>
      <label class="form-label" for="voto-just">Justificação (opcional)</label>
      <input id="voto-just" v-model="justificacao" maxlength="500" class="form-control mb-3" data-foco />
      <p v-if="erro" class="alert alert-danger py-2 small" role="alert">{{ erro.message }}</p>
      <div class="d-flex flex-wrap gap-2">
        <button type="submit" class="btn btn-primary" :disabled="ocupado">{{ voto.votos ? 'Gravar' : `Votar +${valores}` }}</button>
        <button v-if="voto.votos" type="button" class="btn btn-outline-danger" :disabled="ocupado" @click="emit('gravar', { valores: 0 })">Retirar o voto</button>
        <button type="button" class="btn btn-outline-secondary" @click="emit('fechar')">Cancelar</button>
      </div>
    </form>
  </JanelaModal>
</template>

<style scoped>
.contas-voto { display: flex; align-items: center; justify-content: space-around; gap: 0.5rem; margin-bottom: 0.75rem; padding: 0.75rem; border: 1px solid var(--ge-borda); border-radius: 0.75rem; text-align: center; font-size: var(--ge-fs-20); }
.contas-voto dt { font-size: var(--ge-fs-12); font-weight: 600; color: var(--bs-secondary-color); }
.contas-voto dd { margin: 0; font-size: var(--ge-fs-24); font-weight: 800; }
</style>
