<script setup>
import { computed, ref, watch } from 'vue';
import { api } from '@/api/cliente.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { dataHora, nota1 } from '@/util/formatar.js';
import { PERIODOS_QUADRO, reduzirFotografia, textoPeriodo } from '@/util/quadroHonra.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import FotoAluno from '@/components/FotoAluno.vue';

// Quadro de honra especial: o director, o subdirector pedagógico ou a secretaria escolhem o período e o título,
// juntam as fotografias dos alunos do quadro (só desses) e publicam no portal dos encarregados e dos alunos.
// Os painéis da app continuam com o quadro de honra sem fotografias.
const estado = usePedido(() => api.get('/quadro-honra/especial'));
const e = computed(() => estado.dados.value);
const accao = useAccao();
const form = ref({ periodo: '1', titulo: '' });
watch(e, (v) => {
  if (!v) return;
  form.value = v.quadro
    ? { periodo: String(v.quadro.periodo), titulo: v.quadro.titulo }
    : { periodo: form.value.periodo, titulo: form.value.titulo || `Quadro de honra ${v.anoLectivo.designacao}` };
}, { immediate: true });
const versoes = ref({});
const mudouConfig = computed(() => !e.value?.quadro || String(e.value.quadro.periodo) !== form.value.periodo || e.value.quadro.titulo !== form.value.titulo.trim());

async function guardar() {
  const r = await accao.correr(() => api.put('/quadro-honra/especial', { periodo: form.value.periodo, titulo: form.value.titulo }, undefined, { fila: false }),
    'Período e título guardados.');
  if (r) await estado.executar();
}

async function escolherFoto(aluno, evento) {
  const ficheiro = evento.target.files?.[0];
  evento.target.value = '';
  if (!ficheiro) return;
  const r = await accao.correr(async () => {
    const imagem = await reduzirFotografia(ficheiro);
    return api.put(`/quadro-honra/especial/fotografias/${aluno.id}`, { imagem }, undefined, { fila: false });
  }, `Fotografia de ${aluno.nome} guardada.`);
  if (r) {
    versoes.value = { ...versoes.value, [aluno.id]: (versoes.value[aluno.id] ?? 0) + 1 };
    await estado.executar();
  }
}

async function tirarFoto(aluno) {
  const r = await accao.correr(() => api.delete(`/quadro-honra/especial/fotografias/${aluno.id}`), `Fotografia de ${aluno.nome} retirada.`);
  if (r) await estado.executar();
}

async function publicar() {
  const r = await accao.correr(() => api.post('/quadro-honra/especial/publicar', {}, undefined, { fila: false }), 'Quadro de honra publicado no portal.');
  if (r) await estado.executar();
}

async function retirar() {
  const r = await accao.correr(() => api.post('/quadro-honra/especial/retirar', {}, undefined, { fila: false }), 'Quadro de honra retirado do portal.');
  if (r) await estado.executar();
}

const semFoto = computed(() => (e.value?.alunos ?? []).filter((x) => !x.fotografia).length);
</script>

<template>
  <RouterLink :to="{ name: 'inicio' }" class="small">&larr; Início</RouterLink>
  <h1 class="h4 my-2">Quadro de honra especial</h1>
  <p class="text-body-secondary">
    O quadro que a escola publica no portal dos encarregados e dos alunos, com as fotografias dos alunos. Nos painéis da app
    o quadro de honra continua sem fotografias. Só se juntam fotografias aos alunos que estão no quadro.
  </p>

  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <EstadoPedido :carregando="estado.carregando.value && !e" :erro="estado.erro.value" @repetir="estado.executar()">
    <template v-if="e">
      <section class="card shadow-sm mb-3" aria-labelledby="t-config">
        <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
          <h2 id="t-config" class="h6 mb-0">Ano lectivo {{ e.anoLectivo.designacao }}</h2>
          <span v-if="e.quadro?.publicado" class="badge text-bg-success">Publicado no portal · {{ dataHora(e.quadro.publicadoEm) }}</span>
          <span v-else class="badge text-bg-secondary">Ainda não publicado</span>
        </div>
        <form class="card-body row g-3 align-items-end" @submit.prevent="guardar">
          <div class="col-12 col-md-3">
            <label class="form-label" for="qhe-periodo">Período</label>
            <select id="qhe-periodo" v-model="form.periodo" class="form-select">
              <option v-for="p in PERIODOS_QUADRO" :key="p.valor" :value="p.valor">{{ p.valor === 'ano' ? 'Ano lectivo' : `${p.valor}.º trimestre` }}</option>
            </select>
          </div>
          <div class="col-12 col-md-6">
            <label class="form-label" for="qhe-titulo">Título no portal</label>
            <input id="qhe-titulo" v-model="form.titulo" class="form-control" maxlength="120" minlength="3" required />
          </div>
          <div class="col-12 col-md-3 d-grid">
            <button class="btn btn-outline-primary" type="submit" :disabled="accao.ocupado.value || !mudouConfig">Guardar</button>
          </div>
        </form>
      </section>

      <section class="card shadow-sm mb-3" aria-labelledby="t-alunos">
        <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
          <h2 id="t-alunos" class="h6 mb-0">
            Alunos do quadro · {{ textoPeriodo(e.quadro ? String(e.quadro.periodo) : form.periodo) }}
          </h2>
          <span v-if="e.alunos.length" class="small text-body-secondary">
            {{ e.alunos.length }} {{ e.alunos.length === 1 ? 'aluno' : 'alunos' }}<template v-if="semFoto"> · {{ semFoto }} sem fotografia</template>
          </span>
        </div>
        <div v-if="!e.quadro" class="card-body text-body-secondary small">Guarde o período e o título para juntar as fotografias.</div>
        <div v-else-if="!e.alunos.length" class="card-body text-body-secondary small">
          Ainda não há alunos com média de 15 ou mais no {{ textoPeriodo(String(e.quadro.periodo)) }}.
        </div>
        <ul v-else class="list-unstyled mb-0">
          <li v-for="x in e.alunos" :key="x.aluno.id" class="item">
            <span class="posicao">{{ x.posicao }}.º</span>
            <FotoAluno :url="x.fotografia ? `/quadro-honra/especial/fotografias/${x.aluno.id}` : ''" :nome="x.aluno.nome"
                       :versao="versoes[x.aluno.id] ?? 0" :tamanho="56" />
            <span class="flex-grow-1 min-w-0">
              <span class="d-block fw-semibold">{{ x.aluno.nome }}</span>
              <span class="small text-body-secondary">{{ x.turma.designacao }} · média {{ nota1(x.media) }}/{{ x.escalaMaxima }}</span>
            </span>
            <span class="d-flex flex-wrap gap-2 justify-content-end">
              <label class="btn btn-sm btn-outline-primary mb-0" :class="{ disabled: accao.ocupado.value }">
                {{ x.fotografia ? 'Mudar fotografia' : 'Juntar fotografia' }}
                <input type="file" accept="image/jpeg,image/png,image/webp" class="visually-hidden"
                       :aria-label="`Fotografia de ${x.aluno.nome}`" @change="escolherFoto(x.aluno, $event)" />
              </label>
              <button v-if="x.fotografia" type="button" class="btn btn-sm btn-outline-secondary" :disabled="accao.ocupado.value"
                      @click="tirarFoto(x.aluno)">Tirar</button>
            </span>
          </li>
        </ul>
      </section>

      <div v-if="e.quadro" class="d-flex flex-wrap align-items-center gap-2">
        <button type="button" class="btn btn-primary" :disabled="accao.ocupado.value || !e.alunos.length || mudouConfig" @click="publicar">
          {{ e.quadro.publicado ? 'Publicar de novo no portal' : 'Publicar no portal' }}
        </button>
        <button v-if="e.quadro.publicado" type="button" class="btn btn-outline-danger" :disabled="accao.ocupado.value" @click="retirar">
          Retirar do portal
        </button>
        <span class="small text-body-secondary">
          <template v-if="mudouConfig">Guarde as alterações antes de publicar. </template>
          Ao publicar, o portal mostra a lista de agora; se as notas mudarem, publique de novo.
        </span>
      </div>
    </template>
  </EstadoPedido>
</template>

<style scoped>
.min-w-0 { min-width: 0; }
.item { display: flex; flex-wrap: wrap; align-items: center; gap: 0.85rem; padding: 0.75rem 1.25rem; border-top: 1px solid var(--ge-borda); }
.item:first-child { border-top: 0; }
.posicao { width: 2rem; flex: none; font-weight: 800; color: var(--bs-secondary-color); }
</style>
