<script setup>
import BloqueioAparelho from '@/components/BloqueioAparelho.vue';
import { useDadosPortal } from '@/composables/useDadosPortal.js';
import { primeiroNome } from '@/util/portal.js';

// Contactos da escola, o director de turma e o bloqueio deste aparelho.
const { r, ehAluno } = useDadosPortal();
</script>

<template>
  <section class="card shadow-sm" aria-labelledby="t-escola">
    <div class="card-header"><h2 id="t-escola" class="h6 mb-0">{{ r.escola?.nome ?? 'Escola' }}</h2></div>
    <ul class="list-group list-group-flush contactos">
      <li v-if="r.escola?.telefone" class="list-group-item">
        <span class="rotulo">Telefone</span><a :href="`tel:${r.escola.telefone.replace(/\s/g, '')}`">{{ r.escola.telefone }}</a>
      </li>
      <li v-if="r.escola?.emailContacto" class="list-group-item">
        <span class="rotulo">Email</span><a :href="`mailto:${r.escola.emailContacto}`">{{ r.escola.emailContacto }}</a>
      </li>
      <li v-if="r.escola?.morada" class="list-group-item"><span class="rotulo">Morada</span>{{ r.escola.morada }}</li>
      <li v-if="r.escola?.horarioAtendimento" class="list-group-item"><span class="rotulo">Atendimento</span>{{ r.escola.horarioAtendimento }}</li>
      <li class="list-group-item">
        <span class="rotulo">{{ ehAluno ? 'O meu director de turma' : 'Director(a) de turma' }}</span>{{ r.matricula.directorTurma ?? 'Ainda não definido' }}
        <span class="d-block small text-body-secondary">{{ ehAluno ? 'Fala com o teu director de turma para justificar faltas ou falar sobre as tuas notas.'
          : `Para justificar faltas e falar sobre o aproveitamento de ${primeiroNome(r.aluno.nome)}.` }}</span>
      </li>
      <li v-if="!r.escola?.telefone && !r.escola?.emailContacto && !r.escola?.morada" class="list-group-item small text-body-secondary">
        A escola ainda não registou os contactos no PJschool.
      </li>
    </ul>
  </section>
  <div class="mt-3"><BloqueioAparelho /></div>
</template>

<style scoped>
.contactos .rotulo { display: block; font-size: 0.75rem; color: var(--bs-secondary-color); }
</style>
