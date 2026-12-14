<script setup>
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { useAccao } from '@/composables/usePedido.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import IconeMenu from '@/components/IconeMenu.vue';

const auth = useAutenticacao();
const route = useRoute();
const router = useRouter();
const email = ref('');
const palavraPasse = ref('');
const { ocupado, erro, correr } = useAccao();

async function entrar() {
  await correr(() => auth.entrar(email.value, palavraPasse.value));
  if (erro.value) return;
  if (auth.trocaPendente) return router.push({ name: 'trocar-palavra-passe' });
  const destino = typeof route.query.r === 'string' && route.query.r.startsWith('/') ? route.query.r : '/';
  router.push(destino);
}
</script>

<template>
  <div class="ecra-entrar">
    <section class="apresentacao d-none d-lg-flex" data-bs-theme="dark">
      <svg class="circulos" width="520" height="520" viewBox="0 0 520 520" fill="none" stroke="currentColor" aria-hidden="true">
        <circle cx="260" cy="260" r="80" /><circle cx="260" cy="260" r="140" /><circle cx="260" cy="260" r="200" /><circle cx="260" cy="260" r="258" />
      </svg>
      <div class="marca">
        <span class="marca-simbolo"><IconeMenu nome="escola" :tamanho="24" /></span>Gestão Escolar
      </div>
      <div class="mensagem">
        <p class="sobretitulo">Ensino geral e técnico-profissional</p>
        <p class="titulo">Matrículas, notas e pautas da sua escola num só lugar.</p>
        <p class="texto">Os professores lançam a avaliação contínua, o director de turma conduz o conselho de notas
          e a direcção publica as pautas com segurança.</p>
      </div>
      <ul class="vantagens">
        <li><IconeMenu nome="direccao-turma" />Acesso por perfil</li>
        <li><IconeMenu nome="matriculas" />Pautas em PDF</li>
        <li><IconeMenu nome="auditoria" />Histórico auditado</li>
      </ul>
    </section>

    <section class="formulario">
      <div class="caixa">
        <div class="marca-movel d-lg-none">
          <span class="marca-simbolo"><IconeMenu nome="escola" :tamanho="22" /></span>Gestão Escolar
        </div>
        <h1 class="h3 mb-1">Entrar</h1>
        <p class="text-body-secondary mb-4">Use as credenciais que recebeu da escola.</p>
        <div v-if="route.query.expirou" class="alert alert-warning py-2" role="status">A sessão terminou. Entre de novo.</div>
        <form novalidate @submit.prevent="entrar">
          <div class="mb-3">
            <label for="email" class="form-label fw-semibold">Email</label>
            <input id="email" v-model.trim="email" type="email" class="form-control form-control-lg" autocomplete="username"
                   placeholder="nome@escola.ao" required autofocus />
          </div>
          <div class="mb-4">
            <label for="palavra-passe" class="form-label fw-semibold">Palavra-passe</label>
            <input id="palavra-passe" v-model="palavraPasse" type="password" class="form-control form-control-lg"
                   autocomplete="current-password" required />
          </div>
          <MensagemAccao :erro="erro" />
          <button type="submit" class="btn btn-primary btn-lg w-100" :disabled="ocupado || !email || !palavraPasse">
            <span v-if="ocupado" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>Entrar
          </button>
        </form>
        <p class="small text-body-secondary text-center mt-4 mb-0">Esqueceu-se da palavra-passe? Peça à direcção da escola para a repor.</p>
        <p class="small text-center mt-2 mb-0"><RouterLink :to="{ name: 'privacidade' }" class="link-secondary">Política de privacidade</RouterLink></p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.ecra-entrar { display: flex; gap: 0.75rem; min-height: 100vh; padding: 0.75rem; background: var(--ge-moldura); }
.apresentacao {
  flex: 1 1 50%; position: relative; overflow: hidden; flex-direction: column; justify-content: space-between; gap: 3rem;
  padding: 3.5rem 4rem; background: var(--ge-lateral, #16305a); color: #fff; border-radius: 16px;
}
.circulos { position: absolute; right: -140px; bottom: -140px; opacity: 0.07; }
.marca, .marca-movel { display: flex; align-items: center; gap: 0.75rem; font-family: 'Plus Jakarta Sans', sans-serif; font-weight: 800; font-size: 1.125rem; position: relative; }
.marca-movel { margin-bottom: 2rem; color: var(--bs-emphasis-color); }
.marca-simbolo {
  width: 44px; height: 44px; border-radius: 12px; background: var(--ge-amarelo); color: #16305a;
  display: flex; align-items: center; justify-content: center; flex: none;
}
.mensagem { position: relative; max-width: 34rem; }
.sobretitulo { font-size: 0.8125rem; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ge-amarelo); margin: 0; }
.titulo { font-family: 'Plus Jakarta Sans', sans-serif; font-size: 2.6rem; line-height: 1.12; font-weight: 800; letter-spacing: -0.02em; margin: 0.9rem 0 1rem; }
.texto { font-size: 1.05rem; line-height: 1.6; color: #c9d5e8; margin: 0; }
.vantagens { position: relative; list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 1.75rem; font-size: 0.875rem; color: #c9d5e8; }
.vantagens li { display: flex; align-items: center; gap: 0.5rem; }
.vantagens svg { color: var(--ge-amarelo); }
.formulario {
  flex: 1 1 50%; display: flex; align-items: center; justify-content: center; padding: 3rem 1.25rem;
  background: var(--ge-painel); border: 1px solid var(--ge-painel-borda); border-radius: 16px;
}
@media (max-width: 575.98px) { .ecra-entrar { padding: 0.5rem; } }
.caixa { width: 100%; max-width: 25rem; }
</style>
