<script setup>
import { classeComCurso } from '@/util/cursos.js';
import { computed, ref, watch } from 'vue';
import { classes as recursoClasses, cursos as recursoCursos, planosCurriculares } from '@/api/recursos/estrutura.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

// Carga horária de cada disciplina (horas por semana), por classe e curso.
// Fica no plano curricular: aqui só se mudam as horas, o resto do plano mantém-se.
const classes = usePedido(() => recursoClasses.listar(), { inicial: [] });
const cursos = usePedido(() => recursoCursos.listar(), { inicial: [] });
const accao = useAccao();

const classeId = ref('');
const cursoId = ref('');
const classe = computed(() => classes.dados.value.find((c) => c.id === classeId.value));
const precisaCurso = computed(() => classeComCurso(classe.value));
const cursosDoRamo = computed(() => cursos.dados.value.filter((c) => c.ramo === classe.value?.ramo));

const plano = ref(null);
const linhas = ref([]);
const carregando = ref(false);
const erro = ref(null);
const total = computed(() => linhas.value.reduce((s, l) => s + (Number(l.carga) || 0), 0));

async function carregar() {
  plano.value = null;
  linhas.value = [];
  if (!classeId.value || (precisaCurso.value && !cursoId.value)) return;
  carregando.value = true;
  erro.value = null;
  try {
    const lista = await planosCurriculares.listar({ classe: classeId.value, curso: cursoId.value || undefined });
    plano.value = lista.find((p) => (p.curso ?? '') === cursoId.value) ?? null;
    linhas.value = (plano.value?.disciplinas ?? []).map((d) => ({ ...d, carga: d.cargaHorariaSemanal ?? 4 }));
  } catch (e) {
    erro.value = e;
  } finally {
    carregando.value = false;
  }
}
watch([classeId, cursoId], () => { if (!precisaCurso.value) cursoId.value = ''; carregar(); });

const valido = computed(() => linhas.value.every((l) => Number.isInteger(Number(l.carga)) && l.carga >= 1 && l.carga <= 20));

async function gravar() {
  const lista = linhas.value.map((l) => ({
    disciplina: l.disciplina, chave: !!l.chave, cargaHorariaSemanal: Number(l.carga), componente: l.componente ?? null,
  }));
  const r = await accao.correr(() => planosCurriculares.gravar(plano.value.id, { disciplinas: lista }),
    'Carga horária gravada.');
  if (r) carregar();
}
</script>

<template>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <p class="text-body-secondary small">Horas por semana de cada disciplina, por classe (e curso no II Ciclo).
    As disciplinas de cada classe escolhem-se em «Planos curriculares».</p>
  <div class="row g-2 mb-3">
    <div class="col-md-4">
      <label class="form-label" for="ch-classe">Classe</label>
      <select id="ch-classe" v-model="classeId" class="form-select">
        <option value="" disabled>Escolha a classe</option>
        <option v-for="c in classes.dados.value.filter((x) => !x.avaliacaoQualitativa && !x.apenasEstagio)" :key="c.id" :value="c.id">{{ c.designacao }}</option>
      </select>
    </div>
    <div v-if="precisaCurso" class="col-md-4">
      <label class="form-label" for="ch-curso">Curso</label>
      <select id="ch-curso" v-model="cursoId" class="form-select">
        <option value="" disabled>Escolha o curso</option>
        <option v-for="c in cursosDoRamo" :key="c.id" :value="c.id">{{ c.nome }}</option>
      </select>
    </div>
  </div>

  <EstadoPedido v-if="classeId && (!precisaCurso || cursoId)" :carregando="carregando" :erro="erro" @repetir="carregar">
    <div v-if="!plano" class="alert alert-info">Esta classe ainda não tem plano curricular. Escolha primeiro as disciplinas em «Planos curriculares».</div>
    <form v-else class="card shadow-sm" @submit.prevent="gravar">
      <div class="table-responsive">
        <table class="table table-sm mb-0 align-middle">
          <thead><tr><th>Disciplina</th><th class="text-end" style="width: 9rem">Horas por semana</th></tr></thead>
          <tbody>
            <tr v-for="l in linhas" :key="l.disciplina">
              <td><label :for="`ch-${l.disciplina}`">{{ l.nome }}</label> <span v-if="l.sigla" class="text-body-secondary small">({{ l.sigla }})</span></td>
              <td class="text-end"><input :id="`ch-${l.disciplina}`" v-model.number="l.carga" type="number" min="1" max="20" step="1"
                         class="form-control form-control-sm ms-auto text-end" style="width: 5.5rem" :aria-label="`Carga horária de ${l.nome}`" /></td>
            </tr>
          </tbody>
          <tfoot><tr class="fw-semibold"><td>Total semanal</td><td class="text-end" data-total>{{ total }} h</td></tr></tfoot>
        </table>
      </div>
      <div class="card-footer">
        <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value || !valido">Gravar carga horária</button>
        <span v-if="!valido" class="small text-danger ms-2">Cada disciplina tem de ter entre 1 e 20 horas.</span>
      </div>
    </form>
  </EstadoPedido>
</template>
