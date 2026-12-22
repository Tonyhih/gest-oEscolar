<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { contas } from '@/api/recursos/acessos.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import PaginaPublica from '@/components/PaginaPublica.vue';

// Aberta pela ligação do email de confirmação (#/confirmar-email?codigo=...). Confirma logo ao abrir.
// Abre-se com ou sem sessão (meta.sempre): quem já entrou vê o perfil actualizado na próxima vez.
const route = useRoute();
const auth = useAutenticacao();
const codigo = computed(() => String(route.query.codigo ?? ''));
const estado = ref('a-confirmar'); // a-confirmar | confirmado | erro
const mensagem = ref('');

onMounted(async () => {
  if (!codigo.value) { estado.value = 'erro'; mensagem.value = 'A ligação não está completa.'; return; }
  try {
    await contas.confirmarEmail({ codigo: codigo.value });
    estado.value = 'confirmado';
    if (auth.autenticado) auth.actualizar().catch(() => {});
  } catch (e) {
    estado.value = 'erro';
    mensagem.value = e?.message || 'Não foi possível confirmar o email.';
  }
});
</script>

<template>
  <PaginaPublica titulo="Confirmar o email">
    <p v-if="estado === 'a-confirmar'" class="text-body-secondary mb-0" role="status">
      <span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>A confirmar…
    </p>
    <div v-else-if="estado === 'confirmado'" class="vstack gap-3">
      <div class="alert alert-success mb-0" role="status"><strong>Email confirmado.</strong></div>
      <p class="small mb-0">Se um dia se esquecer da palavra-passe, pode recuperá-la com este email.</p>
      <RouterLink :to="{ name: auth.autenticado ? 'inicio' : 'entrar' }" class="btn btn-primary btn-lg">
        {{ auth.autenticado ? 'Continuar' : 'Entrar' }}
      </RouterLink>
    </div>
    <div v-else class="vstack gap-3">
      <div class="alert alert-warning mb-0" role="alert">{{ mensagem }}</div>
      <p class="small mb-0">Entre na sua conta e, no <strong>Perfil</strong>, peça uma ligação nova.</p>
      <RouterLink :to="{ name: auth.autenticado ? 'perfil' : 'entrar' }" class="btn btn-primary">
        {{ auth.autenticado ? 'Ir ao perfil' : 'Entrar' }}
      </RouterLink>
    </div>
  </PaginaPublica>
</template>
