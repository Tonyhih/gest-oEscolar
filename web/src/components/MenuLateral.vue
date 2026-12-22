<script setup>
// Menu lateral (apresentação): os grupos de ligações conforme o perfil e os números ao lado de alguns itens.
// Quem decide os grupos e conta os números é App.vue (util/menu.js, os pedidos de acesso, os avisos do portal).
import IconeMenu from '@/components/IconeMenu.vue';
import { vOnda } from '@/directivas/onda.js';

defineProps({
  /** [{ titulo?, itens: [{ nome, texto }] }], de util/menu.js. */
  grupos: { type: Array, required: true },
  /** Acesso mestre activo: marca o item «mestre». */
  mestre: { type: Boolean, default: false },
  /** Pedidos de acesso ao portal por tratar. */
  pedidosAcesso: { type: Number, default: 0 },
  /** Avisos do portal por ler. */
  avisosPorLer: { type: Number, default: 0 },
});
</script>

<template>
  <nav aria-label="Menu principal">
    <div v-for="g in grupos" :key="g.titulo ?? 'menu'" class="menu-grupo">
      <p v-if="g.titulo" :id="`grupo-${g.itens[0].nome}`" class="menu-grupo-titulo">{{ g.titulo }}</p>
      <ul class="menu-lateral" :aria-labelledby="g.titulo ? `grupo-${g.itens[0].nome}` : undefined">
        <li v-for="item in g.itens" :key="item.nome">
          <!-- O Início do portal é a página-mãe das outras: fica activo só nele -->
          <RouterLink v-onda class="menu-ligacao" :active-class="item.nome === 'portal' ? '' : 'activa'" exact-active-class="activa"
                      :to="{ name: item.nome }">
            <IconeMenu :nome="item.nome" />{{ item.texto }}
            <span v-if="item.nome === 'mestre' && mestre" class="badge rounded-pill text-bg-warning ms-auto">Activo</span>
            <span v-if="item.nome === 'acessos-portal' && pedidosAcesso" class="badge rounded-pill text-bg-warning ms-auto"
                  :aria-label="`${pedidosAcesso} por tratar`">{{ pedidosAcesso }}</span>
            <span v-if="item.nome === 'portal-avisos' && avisosPorLer" class="badge rounded-pill text-bg-danger ms-auto"
                  :aria-label="`${avisosPorLer} por ler`">{{ avisosPorLer }}</span>
          </RouterLink>
        </li>
      </ul>
    </div>
  </nav>
</template>

<style scoped>
.menu-grupo + .menu-grupo { margin-top: 1rem; }
.menu-grupo-titulo {
  margin: 0 0 0.25rem; padding: 0 0.75rem; font-size: 0.75rem; font-weight: 600; letter-spacing: 0.06em;
  text-transform: uppercase; color: var(--ge-lateral-texto);
}
.menu-lateral { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.menu-ligacao {
  position: relative; display: flex; align-items: center; gap: 0.75rem; min-height: 44px; padding: 0 0.75rem;
  border-radius: 8px; color: #fff; text-decoration: none; font-size: 1rem; font-weight: 500;
  transition: background-color 0.2s ease, color 0.2s ease, transform 0.12s ease;
}
.menu-ligacao svg { flex: none; transition: transform 0.2s ease; }
.menu-ligacao:hover { color: #fff; background: rgba(255, 255, 255, 0.12); }
.menu-ligacao:hover svg { transform: translateX(2px); }
/* Ao carregar: o botão afunda ligeiramente */
.menu-ligacao:active { transform: scale(0.97); }
/* Item activo (2.ª cor do menu): azul muito claro, com o texto azul-escuro e o ícone no azul principal.
   A barra amarela (3.ª cor) cresce a partir do centro e o ícone dá um pequeno salto. */
.menu-ligacao.activa { color: var(--ge-menu-activo-texto); font-weight: 600; background: var(--ge-menu-activo); }
.menu-ligacao.activa svg { color: var(--ge-azul-marca); }
.menu-ligacao.activa::before {
  content: ''; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 0 3px 3px 0;
  background: var(--ge-amarelo); animation: barra-entra 0.3s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.menu-ligacao.activa svg { animation: icone-salta 0.4s ease; }
@keyframes barra-entra { from { transform: scaleY(0); } to { transform: scaleY(1); } }
@keyframes icone-salta { 0% { transform: scale(1); } 40% { transform: scale(1.2) rotate(-6deg); } 100% { transform: scale(1); } }
</style>
