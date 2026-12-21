<script setup>
import { useAutenticacao, NOMES_PERFIL } from '@/stores/autenticacao.js';
import InicioProfessor from '@/components/InicioProfessor.vue';
import InicioEscola from '@/components/InicioEscola.vue';

// Cada perfil tem o seu início, que o perfil diz (auth.painel.vista, Fase 2): o professor (InicioProfessor),
// a escola — direcção, subdirectores, secretaria e coordenação — (InicioEscola) e a administração da
// plataforma (atalho para as escolas).
const auth = useAutenticacao();
</script>

<template>
  <InicioProfessor v-if="auth.painel.vista === 'professor'" />
  <InicioEscola v-else-if="auth.painel.vista === 'escola'" />
  <template v-else>
    <h1 class="h3 mb-1">Olá, {{ auth.utilizador.nome }}</h1>
    <p class="text-body-secondary mb-4">{{ NOMES_PERFIL[auth.perfil] }}</p>
    <div class="row g-3">
      <div class="col-12 col-sm-6 col-lg-3">
        <RouterLink :to="{ name: 'escolas' }" class="card h-100 text-decoration-none shadow-sm">
          <div class="card-body">
            <h2 class="h6 card-title text-primary">Escolas</h2>
            <p class="card-text small text-body-secondary mb-0">Registar escolas, activar ou desactivar, criar a conta do director.</p>
          </div>
        </RouterLink>
      </div>
      <div v-if="auth.podeVer('cobranca')" class="col-12 col-sm-6 col-lg-3">
        <RouterLink :to="{ name: 'cobranca' }" class="card h-100 text-decoration-none shadow-sm">
          <div class="card-body">
            <h2 class="h6 card-title text-primary">Cobrança</h2>
            <p class="card-text small text-body-secondary mb-0">Preço por aluno, notas de cobrança, pago ou não pago e a auditoria da plataforma.</p>
          </div>
        </RouterLink>
      </div>
    </div>
  </template>
</template>
