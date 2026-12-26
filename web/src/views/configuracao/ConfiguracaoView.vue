<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAutenticacao } from '@/stores/autenticacao.js';
import AnosLectivos from './AnosLectivos.vue';
import ClassesEscola from './ClassesEscola.vue';
import CursosDisciplinas from './CursosDisciplinas.vue';
import PlanosCurriculares from './PlanosCurriculares.vue';
import DadosEscola from './DadosEscola.vue';
import CargaHoraria from './CargaHoraria.vue';
import AutorizacaoTurmas from './AutorizacaoTurmas.vue';
import DadosFiscais from './DadosFiscais.vue';
import TurmasView from '@/views/TurmasView.vue';
import { TURMAS_NA_CONFIGURACAO } from '@/util/menu.js';
import { escola as recursoEscola } from '@/api/recursos/escola.js';
import { usePedido } from '@/composables/usePedido.js';

const auth = useAutenticacao();
// O separador «Dados fiscais» só existe para o director de uma escola com a facturação electrónica ligada
const escola = usePedido(() => recursoEscola.obter(), { imediato: auth.perfil === 'director' });
// Direcção pedagógica: ano, avaliação, plano de estudos e carga horária; coordenação: cursos e planos;
// direcção administrativa: dados da escola (os que saem nos documentos).
const estrutura = computed(() => auth.pedagogica || auth.perfil === 'coordenador');
const separadores = computed(() => [
  ...(auth.pedagogica ? [{ id: 'anos', texto: 'Ano lectivo', comp: AnosLectivos }, { id: 'classes', texto: 'Classes e avaliação', comp: ClassesEscola }] : []),
  // O director cria e gere as turmas aqui (saíram do menu dele); /turmas traz para este separador
  ...(TURMAS_NA_CONFIGURACAO.includes(auth.perfil) ? [{ id: 'turmas', texto: 'Turmas', comp: TurmasView, props: { separador: true } }] : []),
  ...(estrutura.value ? [{ id: 'cursos', texto: 'Cursos e disciplinas', comp: CursosDisciplinas },
    { id: 'planos', texto: 'Planos curriculares', comp: PlanosCurriculares },
    { id: 'carga', texto: 'Carga horária', comp: CargaHoraria }] : []),
  ...(auth.administrativa ? [{ id: 'escola', texto: 'Dados da escola', comp: DadosEscola }] : []),
  ...(auth.perfil === 'director' ? [{ id: 'permissoes', texto: 'Permissões', comp: AutorizacaoTurmas }] : []),
  ...(auth.perfil === 'director' && escola.dados.value?.facturacaoElectronica ? [{ id: 'fiscal', texto: 'Dados fiscais', comp: DadosFiscais }] : []),
]);
// O separador fica no endereço (?separador=anos): pode ligar-se directo a ele e não se perde ao recarregar
const route = useRoute();
const router = useRouter();
const activo = computed(() => (separadores.value.some((s) => s.id === route.query.separador) ? route.query.separador : separadores.value[0].id));
const escolher = (id) => router.replace({ query: { ...route.query, separador: id === separadores.value[0].id ? undefined : id } });
const actual = computed(() => separadores.value.find((s) => s.id === activo.value));
</script>

<template>
  <h1 class="h4 mb-3">Configuração da escola</h1>
  <ul class="nav nav-tabs mb-3" role="tablist">
    <li v-for="s in separadores" :key="s.id" class="nav-item" role="presentation">
      <button type="button" class="nav-link" :class="{ active: activo === s.id }" role="tab" :aria-selected="activo === s.id"
              @click="escolher(s.id)">{{ s.texto }}</button>
    </li>
  </ul>
  <KeepAlive><component :is="actual.comp" :key="actual.id" v-bind="actual.props" /></KeepAlive>
</template>
