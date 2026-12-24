<script setup>
import IconeMenu from '@/components/IconeMenu.vue';
import MarcaPJ from '@/components/MarcaPJ.vue';
import ContactosRodape from '@/components/ContactosRodape.vue';

// Moldura das páginas públicas do encarregado (activar a conta, pedir o acesso, recuperar a palavra-passe):
// o mesmo fundo azul e o mesmo cartão do ecrã de entrada.
// Sem «voltar», o cartão não leva ao ecrã de entrada da escola (a entrada da administração da plataforma).
defineProps({
  titulo: { type: String, required: true }, subtitulo: { type: String, default: '' },
  icone: { type: String, default: 'alunos' }, voltar: { type: Boolean, default: true },
});
</script>

<template>
  <div class="pagina-publica">
    <header class="topo">
      <RouterLink :to="{ name: 'entrar', query: { perfil: 'encarregado' } }" class="marca">
        <span class="marca-simbolo"><MarcaPJ :tamanho="78" /></span><span><span class="visually-hidden">PJ</span><span class="marca-school">school</span></span>
      </RouterLink>
    </header>
    <section class="palco">
      <div class="cartao">
        <RouterLink v-if="voltar" :to="{ name: 'entrar', query: { perfil: 'encarregado' } }" class="voltar small">&larr; Entrar</RouterLink>
        <div class="d-flex align-items-center gap-3 my-3">
          <span class="icone" aria-hidden="true"><IconeMenu :nome="icone" :tamanho="24" /></span>
          <div>
            <h1 class="h3 mb-0">{{ titulo }}</h1>
            <p v-if="subtitulo" class="text-body-secondary mb-0">{{ subtitulo }}</p>
          </div>
        </div>
        <slot />
      </div>
      <div class="rodape d-flex flex-wrap justify-content-center gap-2 column-gap-3">
        <RouterLink :to="{ name: 'privacidade' }" class="rodape">Política de privacidade</RouterLink>
        <ContactosRodape />
      </div>
    </section>
  </div>
</template>

<style scoped>
.pagina-publica { min-height: 100vh; min-height: 100dvh; background: var(--ge-moldura); }
/* A barra fica alinhada com a borda do cartão azul por baixo, e a altura acompanha o logótipo */
.pagina-publica { --logo: 104px; --margem: 0.75rem; --barra-y: 0.75rem; --barra-topo: 0.4rem; }
.topo { display: flex; align-items: center; min-height: calc(var(--logo) + var(--barra-topo) + var(--barra-y)); padding: max(var(--barra-topo), env(safe-area-inset-top)) var(--margem) var(--barra-y); background: var(--ge-azul-fundo); }
.marca { display: inline-flex; align-items: center; gap: 0.4rem; color: #fff; text-decoration: none; font-family: var(--bs-body-font-family); font-weight: 800; font-size: 1.9rem; line-height: 1; }
.marca-simbolo { width: var(--logo); height: var(--logo); border-radius: calc(var(--logo) * 0.22); flex: none; background: #101729; display: inline-flex; align-items: center; justify-content: center; }
.marca-school { color: var(--ge-amarelo); }
.palco {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.5rem;
  min-height: calc(100vh - var(--logo) - var(--barra-topo) - var(--barra-y) - 2 * var(--margem));
  min-height: calc(100dvh - var(--logo) - var(--barra-topo) - var(--barra-y) - 2 * var(--margem)); margin: var(--margem); padding: 2rem 1rem; border-radius: 18px;
  background: radial-gradient(120% 90% at 85% 10%, #1565c0 0%, #0d47a1 60%, #0a3680 100%);
}
.cartao { width: 100%; max-width: 28rem; padding: 2rem; border-radius: 1.25rem; background: var(--bs-body-bg); box-shadow: 0 24px 60px rgba(0, 0, 0, 0.25); }
.voltar { text-decoration: none; font-weight: 600; }
.icone { display: inline-flex; align-items: center; justify-content: center; width: 3rem; height: 3rem; border-radius: 0.9rem; background: var(--ge-amarelo); color: #0d2a52; flex: none; }
.rodape { color: #e3f2fd; font-size: 0.8125rem; }
@media (max-width: 575.98px) {
  .pagina-publica { --logo: clamp(80px, 26vw, 104px); --margem: 0.5rem; --barra-y: 0.5rem; --barra-topo: 0.2rem; }
  .marca { font-size: clamp(1.75rem, 8.5vw, 2.25rem); gap: 0.35rem; }
  .palco { padding: 1.25rem 0.75rem; }
  .cartao { padding: 1.5rem 1.25rem; }
}
</style>
