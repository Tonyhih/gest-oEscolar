<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { usePedido } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import AcessosTurma from '@/components/AcessosTurma.vue';

// Passo 6 de «Criar uma turma»: os acessos dos alunos e dos encarregados de uma turma ao portal.
// É o mesmo cartão da página da turma (AcessosTurma), aqui com a escolha da turma à frente.
// A turma fica no endereço (?turma=…): não se perde ao recarregar e pode ligar-se directo a ela.
const route = useRoute();
const router = useRouter();
const turmas = usePedido(() => recursoTurmas.listar(), { inicial: [] });
const turmaId = computed({
  get: () => (turmas.dados.value.some((t) => t.id === route.query.turma) ? route.query.turma : ''),
  set: (id) => router.replace({ query: { ...route.query, turma: id || undefined } }),
});
</script>

<template>
  <h1 class="h4 mb-1">Credenciais</h1>
  <p class="text-body-secondary mb-3">Folhas de acesso ao portal para os alunos e os encarregados de uma turma.</p>

  <EstadoPedido :carregando="turmas.carregando.value" :erro="turmas.erro.value" :vazio="turmas.dados.value.length === 0"
                @repetir="turmas.executar()">
    <template #vazio>Ainda não há turmas no ano lectivo activo. Comece pelos passos 1 e 2 de «Criar uma turma».</template>

    <div class="mb-3" style="max-width: 24rem">
      <label class="form-label small" for="cred-turma">Turma</label>
      <select id="cred-turma" v-model="turmaId" class="form-select">
        <option value="">— Escolha a turma —</option>
        <option v-for="t in turmas.dados.value" :key="t.id" :value="t.id">{{ t.designacao }}</option>
      </select>
    </div>
    <template v-if="turmaId">
      <AcessosTurma :key="turmaId" :turma="turmaId" class="mb-2" />
      <RouterLink :to="{ name: 'turma', params: { id: turmaId } }" class="small">Abrir a página da turma</RouterLink>
    </template>
    <p v-else class="small text-body-secondary">Escolha a turma depois de pôr os alunos na turma (passo 5, Matrículas).</p>
  </EstadoPedido>
</template>
