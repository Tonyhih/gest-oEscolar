<script setup>
import { computed, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { comunicados as recurso } from '@/api/recursos/comunicados.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { classes as recursoClasses } from '@/api/recursos/estrutura.js';
import { useAccao, usePedido } from '@/composables/usePedido.js';
import { PERFIS_DESTINO, textoDestino } from '@/util/comunicados.js';
import MensagemAccao from '@/components/MensagemAccao.vue';

// Editor de um comunicado: escrever um novo ou alterar um que ainda não está arquivado. O id para alterar vem na
// query (?id=…); sem id, é um comunicado novo. Os destinos juntam-se um a um (toda a escola, um perfil, uma turma
// ou um nível). Guardar deixa-o em rascunho; a publicação faz-se na lista ou na página do comunicado.
const route = useRoute();
const router = useRouter();
const accao = useAccao();
const id = computed(() => (typeof route.query.id === 'string' ? route.query.id : null));
const aEditar = computed(() => Boolean(id.value));

const listaTurmas = usePedido(() => recursoTurmas.listar(), { inicial: [] });
const listaClasses = usePedido(() => recursoClasses.listar(), { inicial: [] });

const form = reactive({ titulo: '', mensagem: '', fixado: false, requerConfirmacao: false, publicarEm: '', destinos: [] });

// Quando se abre para editar, carrega os dados actuais
if (aEditar.value) {
  usePedido(() => recurso.obter(id.value)).executar().then((c) => {
    if (!c) return;
    Object.assign(form, {
      titulo: c.titulo, mensagem: c.mensagem, fixado: c.fixado, requerConfirmacao: c.requerConfirmacao,
      publicarEm: c.publicarEm ? c.publicarEm.slice(0, 16) : '', destinos: c.destinos ?? [],
    });
  });
}

// Novo destino a acrescentar
const novo = reactive({ tipo: 'escola', ref: '' });
const nomes = computed(() => ({
  turmas: Object.fromEntries((listaTurmas.dados.value ?? []).map((t) => [t.id, t.designacao])),
  niveis: Object.fromEntries((listaClasses.dados.value ?? []).map((c) => [c.id, c.designacao])),
}));
function acrescentar() {
  const d = novo.tipo === 'escola' ? { tipo: 'escola' } : { tipo: novo.tipo, ref: novo.ref };
  if (novo.tipo !== 'escola' && !novo.ref) return;
  const chave = (x) => `${x.tipo}:${x.ref ?? ''}`;
  if (!form.destinos.some((x) => chave(x) === chave(d))) form.destinos.push(d);
  novo.ref = '';
}
const remover = (i) => form.destinos.splice(i, 1);
const textoDe = (d) => textoDestino(d, nomes.value);

const corpo = () => ({
  titulo: form.titulo.trim(), mensagem: form.mensagem.trim(), destinos: form.destinos,
  fixado: form.fixado, requerConfirmacao: form.requerConfirmacao,
  publicarEm: form.publicarEm ? new Date(form.publicarEm).toISOString() : null,
});
async function guardar() {
  if (!form.destinos.length) { accao.erro.value = { message: 'Escolha pelo menos um destino.' }; return; }
  const r = aEditar.value
    ? await accao.correr(() => recurso.editar(id.value, corpo()), 'Comunicado guardado.')
    : await accao.correr(() => recurso.criar(corpo()), 'Comunicado criado.');
  if (r?.id) router.push({ name: 'comunicado', params: { id: r.id } });
}
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-3">
    <h1 class="h4 mb-0">{{ aEditar ? 'Alterar comunicado' : 'Novo comunicado' }}</h1>
    <RouterLink class="btn btn-link" :to="{ name: 'comunicados' }">← Comunicados</RouterLink>
  </div>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

  <form class="row g-3" @submit.prevent="guardar">
    <div class="col-12 col-lg-8">
      <label class="form-label" for="c-titulo">Título</label>
      <input id="c-titulo" v-model="form.titulo" class="form-control" maxlength="120" required minlength="3">
    </div>
    <div class="col-12 col-lg-4">
      <label class="form-label" for="c-publicar">Publicar a partir de (opcional)</label>
      <input id="c-publicar" v-model="form.publicarEm" type="datetime-local" class="form-control">
    </div>
    <div class="col-12">
      <label class="form-label" for="c-mensagem">Mensagem</label>
      <textarea id="c-mensagem" v-model="form.mensagem" class="form-control" rows="5" maxlength="4000" required></textarea>
    </div>

    <div class="col-12">
      <fieldset class="border rounded p-3">
        <legend class="h6">Destinos</legend>
        <ul class="list-inline mb-2">
          <li v-for="(d, i) in form.destinos" :key="`${d.tipo}:${d.ref ?? ''}`" class="list-inline-item">
            <span class="badge text-bg-secondary">
              {{ textoDe(d) }}
              <button type="button" class="btn-close btn-close-white ms-1" aria-label="Remover" @click="remover(i)"></button>
            </span>
          </li>
          <li v-if="!form.destinos.length" class="list-inline-item text-body-secondary small">Ainda sem destinos.</li>
        </ul>
        <div class="row g-2 align-items-end">
          <div class="col-12 col-sm-4">
            <label class="form-label small" for="c-tipo">Tipo</label>
            <select id="c-tipo" v-model="novo.tipo" class="form-select">
              <option value="escola">Toda a escola</option>
              <option value="perfil">Perfil</option>
              <option value="turma">Turma</option>
              <option value="nivel">Nível (classe)</option>
            </select>
          </div>
          <div v-if="novo.tipo !== 'escola'" class="col-12 col-sm-5">
            <label class="form-label small" for="c-ref">Alvo</label>
            <select v-if="novo.tipo === 'perfil'" id="c-ref" v-model="novo.ref" class="form-select">
              <option value="">Escolha…</option>
              <option v-for="(texto, codigo) in PERFIS_DESTINO" :key="codigo" :value="codigo">{{ texto }}</option>
            </select>
            <select v-else-if="novo.tipo === 'turma'" id="c-ref" v-model="novo.ref" class="form-select">
              <option value="">Escolha…</option>
              <option v-for="t in listaTurmas.dados.value ?? []" :key="t.id" :value="t.id">{{ t.designacao }}</option>
            </select>
            <select v-else id="c-ref" v-model="novo.ref" class="form-select">
              <option value="">Escolha…</option>
              <option v-for="c in listaClasses.dados.value ?? []" :key="c.id" :value="c.id">{{ c.designacao }}</option>
            </select>
          </div>
          <div class="col-12 col-sm-3">
            <button type="button" class="btn btn-outline-primary w-100" @click="acrescentar">Acrescentar</button>
          </div>
        </div>
      </fieldset>
    </div>

    <div class="col-12 d-flex flex-wrap gap-3">
      <div class="form-check">
        <input id="c-fixado" v-model="form.fixado" class="form-check-input" type="checkbox">
        <label class="form-check-label" for="c-fixado">Fixar no topo</label>
      </div>
      <div class="form-check">
        <input id="c-confirmar" v-model="form.requerConfirmacao" class="form-check-input" type="checkbox">
        <label class="form-check-label" for="c-confirmar">Pedir confirmação de leitura</label>
      </div>
    </div>

    <div class="col-12">
      <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">{{ aEditar ? 'Guardar' : 'Criar comunicado' }}</button>
    </div>
  </form>
</template>
