<script setup>
import { ref, watch } from 'vue';
import { api } from '@/api/cliente.js';
import { useAccao } from '@/composables/usePedido.js';

// Datas das provas do trimestre (prova do professor e prova trimestral; CP1 e CP2 no técnico).
// O aluno e o encarregado vêem-nas em «Próximas provas» no portal. Uma data apagada tira a prova do portal.
const props = defineProps({
  turma: { type: String, required: true },
  disciplina: { type: String, required: true },
  trimestre: { type: Number, required: true },
  tecnico: { type: Boolean, default: false },
});
const datas = ref({ npp: '', npt: '' });
const gravadas = ref({ npp: '', npt: '' });
const accao = useAccao();
const caminho = () => `/turmas/${props.turma}/disciplinas/${props.disciplina}/provas`;

async function carregar() {
  try {
    const r = await api.get(caminho(), { trimestre: props.trimestre });
    datas.value = { npp: r.npp ?? '', npt: r.npt ?? '' };
    gravadas.value = { ...datas.value };
  } catch { datas.value = { npp: '', npt: '' }; gravadas.value = { npp: '', npt: '' }; }
}
watch(() => [props.turma, props.disciplina, props.trimestre].join(), carregar, { immediate: true });

async function gravar(prova) {
  if (datas.value[prova] === gravadas.value[prova]) return;
  const r = await accao.correr(() => api.put(caminho(), { [prova]: datas.value[prova] || null }, { trimestre: props.trimestre }),
    datas.value[prova] ? 'Data gravada: aparece no portal do aluno.' : 'Data apagada.');
  if (r) { datas.value[prova] = r[prova] ?? ''; gravadas.value[prova] = datas.value[prova]; } else datas.value[prova] = gravadas.value[prova];
}
const NOMES = (tecnico) => (tecnico ? { npp: '1.ª prova (CP1)', npt: '2.ª prova (CP2)' } : { npp: 'Prova do professor', npt: 'Prova trimestral' });
</script>

<template>
  <section class="datas-provas" aria-label="Datas das provas" data-datas-provas>
    <span class="titulo">Datas das provas</span>
    <label v-for="(nome, prova) in NOMES(tecnico)" :key="prova" class="campo">
      <span>{{ nome }}</span>
      <input v-model="datas[prova]" type="date" class="form-control form-control-sm" :data-prova="prova" @change="gravar(prova)" />
    </label>
    <span v-if="accao.erro.value" class="small text-danger" role="alert">{{ accao.erro.value.message }}</span>
    <span v-else-if="accao.sucesso.value" class="small text-success" role="status">{{ accao.sucesso.value }}</span>
    <span v-else class="small text-body-secondary">Os alunos e os encarregados vêem-nas no portal.</span>
  </section>
</template>

<style scoped>
.datas-provas {
  display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; padding: 0.6rem 0.9rem; margin-bottom: 0.75rem;
  border: 1px dashed var(--ge-borda); border-radius: 0.75rem; background: var(--bs-body-bg);
}
.titulo { font-weight: 600; font-size: 0.875rem; }
.campo { display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.8125rem; margin: 0; }
.campo input { width: auto; }
</style>
