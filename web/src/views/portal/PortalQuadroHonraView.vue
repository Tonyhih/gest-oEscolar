<script setup>
import { useDadosPortal } from '@/composables/useDadosPortal.js';
import QuadroHonra from '@/components/QuadroHonra.vue';
import QuadroHonraEspecial from '@/components/QuadroHonraEspecial.vue';

// Quadro de honra: o da turma (com a posição do próprio aluno) e o especial da escola, com fotografias,
// quando a escola o publicar. Só contam as notas publicadas.
const { r, ehAluno, leitor } = useDadosPortal();
</script>

<template>
  <div class="vstack gap-3">
    <QuadroHonra v-if="r.tipo === 'notas'" :url="`/portal/alunos/${r.aluno.id}/quadro-honra`" :destacar="r.aluno.id"
                 :rotulo-destaque="ehAluno ? 'Eu' : 'Educando'" :limite="20" portal posicao
                 :rotulo-posicao="ehAluno ? 'A minha posição na turma' : `Posição de ${leitor.nome} na turma`" />
    <QuadroHonraEspecial :aluno="r.aluno.id" :rotulo-destaque="ehAluno ? 'Eu' : 'Educando'" />
    <p v-if="r.tipo !== 'notas'" class="small text-body-secondary mb-0">
      O quadro de honra da turma conta as médias das notas; esta classe não tem notas por disciplina.
    </p>
  </div>
</template>
