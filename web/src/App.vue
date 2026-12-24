<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAutenticacao, NOMES_PERFIL } from '@/stores/autenticacao.js';
import IconeMenu from '@/components/IconeMenu.vue';
import MarcaPJ from '@/components/MarcaPJ.vue';
import { vOnda } from '@/directivas/onda.js';
import Notificacoes from '@/components/Notificacoes.vue';
import PesquisaRapida from '@/components/PesquisaRapida.vue';
import EstadoLigacao from '@/components/EstadoLigacao.vue';
import AvisoSessao from '@/components/AvisoSessao.vue';
import EcraBloqueio from '@/components/EcraBloqueio.vue';
import AreaProtegida from '@/components/AreaProtegida.vue';
import ContactosRodape from '@/components/ContactosRodape.vue';
import MenuLateral from '@/components/MenuLateral.vue';
import CartaoUtilizador from '@/components/CartaoUtilizador.vue';
import { contarFila } from '@/offline/fila.js';
import { ligacao } from '@/offline/estado.js';
import { gruposMenu, itemActivo } from '@/util/menu.js';
import { usePortal } from '@/stores/portal.js';
import { pedidosAcesso as recursoPedidosAcesso } from '@/api/recursos/acessos.js';
import { chaveEcra } from '@/util/ecra.js';

const auth = useAutenticacao();
const route = useRoute();
const router = useRouter();

// Menu conforme o perfil, definido num só sítio (util/menu.js); a API volta a verificar as permissões
// No portal, o menu acompanha o educando escolhido: sem Propinas se a escola não as mostra, e o nome das notas
const portal = usePortal();
const grupos = computed(() => (!auth.autenticado ? []
  : gruposMenu(auth.perfil, {
    ehDirectorTurma: auth.ehDirectorTurma,
    painel: auth.painel,
    propinas: !portal.resumo || portal.resumo.financas !== null,
    avaliacao: portal.resumo?.tipo,
  })));
// O item activo do menu: só um, mesmo quando vários abrem a Configuração (os passos de «Criar uma turma»)
const itemMenuActivo = computed(() => itemActivo(grupos.value, { name: route.name, query: route.query }));

// Pedidos de acesso ao portal por tratar: o número aparece no menu (conta-se ao entrar e ao sair da página dos pedidos)
const verPedidos = computed(() => auth.autenticado && auth.podeVer('acessos-portal'));
const pedidosAcesso = ref(0);
async function contarPedidosAcesso() {
  if (!verPedidos.value) { pedidosAcesso.value = 0; return; }
  try { pedidosAcesso.value = (await recursoPedidosAcesso.listar()).length; } catch { /* sem rede: fica o número anterior */ }
}
watch(verPedidos, contarPedidosAcesso, { immediate: true });
watch(() => route.name, (novo, antigo) => { if (antigo === 'acessos-portal' || novo === 'inicio') contarPedidosAcesso(); });

// Pesquisa rápida de alunos: para quem trabalha com as fichas (o professor não pesquisa a escola toda)
const pesquisaAlunos = computed(() => ['director', 'subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador'].includes(auth.perfil));
const pesquisa = ref(null);
// No telemóvel, a lupa da barra de cima abre o menu já com a caixa de pesquisa pronta a escrever
async function abrirPesquisa() {
  menuAberto.value = true;
  await nextTick();
  pesquisa.value?.focar();
}

// Telemóvel e tablet: o menu abre em ecrã inteiro (nada fica visível por baixo).
// Fecha-se ao mudar de página, com Esc ou no botão; a página por baixo não desliza.
const menuAberto = ref(false);
watch(() => route.fullPath, () => { menuAberto.value = false; });
watch(menuAberto, (aberto) => { document.documentElement.classList.toggle('menu-aberto', aberto); });
const fecharComEsc = (e) => { if (e.key === 'Escape') menuAberto.value = false; };
onMounted(() => document.addEventListener('keydown', fecharComEsc));
onBeforeUnmount(() => document.removeEventListener('keydown', fecharComEsc));

async function sair() {
  const fila = await contarFila().catch(() => []);
  if (fila.length && !confirm(`Há ${fila.length} ${fila.length === 1 ? 'registo feito sem internet que ainda não foi enviado' : 'registos feitos sem internet que ainda não foram enviados'}. `
    + 'Se sair agora, perdem-se. Sair mesmo assim?')) return;
  const apagar = auth.sair();
  router.push({ name: 'entrar', query: { passo: 'formulario' } });
  await apagar;
}
</script>

<template>
  <a class="visually-hidden-focusable position-absolute p-2 bg-body z-3" href="#conteudo">Saltar para o conteúdo</a>

  <!-- Bloqueio do aparelho: por cima de tudo, e a aplicação sai da página até ao PIN (não perde o que se escrevia) -->
  <EcraBloqueio v-if="auth.ecraBloqueio" :key="auth.ecraBloqueio" :modo="auth.ecraBloqueio" />

  <AreaProtegida v-if="auth.autenticado" :escondida="Boolean(auth.ecraBloqueio)">
    <div class="disposicao">
      <aside class="lateral" :class="{ aberta: menuAberto }" data-bs-theme="dark">
        <div class="lateral-topo">
          <!-- O botão do menu fica à esquerda, antes da marca -->
          <button v-onda class="botao-menu d-lg-none" type="button" aria-controls="menu" :aria-expanded="menuAberto"
                  :aria-label="menuAberto ? 'Fechar o menu' : 'Abrir o menu'" @click="menuAberto = !menuAberto">
            <IconeMenu nome="menu" :tamanho="22" />
          </button>
          <RouterLink class="marca" :to="{ name: 'inicio' }">
            <!-- A marca PJschool fica sempre no canto; o logótipo da escola aparece no cartão do Início -->
            <span class="marca-simbolo"><MarcaPJ :tamanho="58" /></span>
            <span class="marca-texto">
              <span class="marca-nome"><span class="visually-hidden">PJ</span><span class="marca-school">school</span></span>
              <span v-if="auth.utilizador.escola" class="marca-escola">{{ auth.utilizador.escola.nome }}</span>
            </span>
          </RouterLink>
          <button v-if="pesquisaAlunos && !menuAberto" v-onda class="botao-menu d-lg-none ms-auto" type="button"
                  aria-label="Abrir a pesquisa rápida" @click="abrirPesquisa">
            <IconeMenu nome="pesquisa" :tamanho="20" />
          </button>
        </div>

        <div id="menu" class="lateral-corpo" :class="{ show: menuAberto }">
          <PesquisaRapida v-if="pesquisaAlunos" ref="pesquisa" />
          <MenuLateral :grupos="grupos" :mestre="auth.mestre" :pedidos-acesso="pedidosAcesso" :avisos-por-ler="portal.naoLidos"
                       :activo="itemMenuActivo" />

          <CartaoUtilizador :nome="auth.utilizador.nome" :perfil="NOMES_PERFIL[auth.perfil]" @sair="sair" />
        </div>
      </aside>

      <!-- Com o menu do telemóvel aberto, o conteúdo por baixo fica inactivo -->
      <div class="area" :inert="menuAberto || undefined">
        <main id="conteudo" class="container-xxl py-4 px-3 px-lg-4">
          <EstadoLigacao />
          <AvisoSessao />
          <!-- Transição suave entre páginas: o ecrã é refeito quando muda o caminho (outra turma ou disciplina), não a query -->
          <!-- Acabado de entrar, a rota ainda é a da entrada: o formulário não se volta a montar aqui, vazio (o iPhone
               decide que palavra-passe guardar quando ele sai do ecrã) -->
          <RouterView v-if="!route.meta.publica || route.meta.sempre" v-slot="{ Component, route: r }">
            <Transition name="pagina" mode="out-in">
              <!-- «Actualizar» no aviso da rede lenta refaz o ecrã (ligacao.refazer) sem recarregar a aplicação -->
              <div :key="`${chaveEcra(r)}#${ligacao.refazer}`"><component :is="Component" /></div>
            </Transition>
          </RouterView>
        </main>
        <footer class="container-xxl px-3 px-lg-4 pb-3 small text-body-secondary nao-imprimir d-flex flex-wrap gap-2 column-gap-3">
          <RouterLink :to="{ name: 'privacidade' }" class="link-secondary">Política de privacidade</RouterLink>
          <ContactosRodape />
        </footer>
      </div>
    </div>
  </AreaProtegida>

  <!-- Um aviso pode ter o nome de um aluno: com o PIN pedido, também não aparece -->
  <Notificacoes v-if="auth.ecraBloqueio !== 'desbloquear'" />

  <template v-if="!auth.autenticado">
    <main id="conteudo" :class="route.meta.ecraCheio ? '' : 'container-lg py-4 px-3'">
      <!-- Só páginas públicas: ao sair, o ecrã anterior não chega a montar-se sem sessão (pedidos sem token) -->
      <RouterView v-if="route.meta.publica || route.meta.sempre" />
    </main>
    <footer v-if="!route.meta.ecraCheio" class="container-lg px-3 pb-3 small text-body-secondary nao-imprimir d-flex flex-wrap gap-2 column-gap-3">
      <RouterLink :to="{ name: 'privacidade' }" class="link-secondary">Política de privacidade</RouterLink>
      <ContactosRodape />
    </footer>
  </template>
</template>

<style scoped>
.disposicao { display: flex; gap: 0.75rem; min-height: 100vh; padding: 0.75rem; background: var(--ge-moldura); }
/* O conteúdo fica num painel claro, rodeado pela moldura azul clara */
.area {
  flex: 1; min-width: 0; display: flex; flex-direction: column;
  background: var(--ge-painel); border: 1px solid var(--ge-painel-borda); border-radius: 16px;
}
.area main { flex: 1; }

.lateral {
  background: var(--ge-lateral);
  color: var(--ge-lateral-texto);
  width: 264px;
  flex: none;
  position: sticky;
  top: 0.75rem;
  height: calc(100vh - 1.5rem);
  border-radius: 16px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  padding: 0.75rem 0.875rem 1.25rem;
}
.lateral-topo { display: flex; align-items: center; gap: 0.75rem; padding: 0 0.5rem; }
.lateral-corpo { flex: 1; display: flex; flex-direction: column; gap: 1.5rem; padding-top: 1.5rem; }

.marca { display: flex; align-items: center; gap: 0.4rem; color: #fff; text-decoration: none; min-width: 0; }
.marca-simbolo {
  width: 78px; height: 78px; flex: none; border-radius: 18px; box-shadow: 0 2px 8px rgb(0 0 0 / 18%);
  background: #101729; /* o quadrado azul-noite do ícone do PJschool */
  display: flex; align-items: center; justify-content: center;
}
.marca-school { color: var(--ge-amarelo); }
.marca-texto { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; }
/* 36 px em negrito: a marca PJschool bem visível, também sobre o azul claro do topo do menu */
.marca-nome { font-weight: 800; font-size: 2.25rem; letter-spacing: -0.01em; line-height: 1.1; }
/* O símbolo PJ acompanha o tamanho da caixa (também quando a caixa encolhe no telemóvel) */
.marca-simbolo svg { width: 74%; height: 74%; }
/* O símbolo PJ e a palavra «school» lêem-se juntos como «PJschool»: lado a lado e próximos.
   No computador, o nome da escola fica por baixo, centrado, com toda a largura do menu. */
@media (min-width: 992px) {
  .lateral-topo { justify-content: center; }
  .marca { display: grid; grid-template-columns: auto auto; justify-content: center; align-items: center; gap: 0.5rem 0.4rem; text-align: center; width: 100%; }
  .marca-texto { display: contents; }
  .marca-escola { grid-column: 1 / -1; max-width: 100%; }
}
.marca-escola { font-size: 0.875rem; color: var(--ge-lateral-texto); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.botao-menu {
  width: 44px; height: 44px; flex: none; border: 1px solid rgba(255, 255, 255, 0.2); border-radius: 10px;
  background: transparent; color: #fff; display: inline-flex; align-items: center; justify-content: center;
}

/* Os botões do menu também afundam ao carregar (os do utilizador estão em CartaoUtilizador.vue) */
.botao-menu:active { transform: scale(0.95); }
.botao-menu { transition: transform 0.12s ease, background-color 0.2s ease; }
.botao-menu:hover { background: rgba(255, 255, 255, 0.08); }
/* Ícone do menu (telemóvel): as três linhas viram um X quando o menu abre */
.botao-menu :deep(path) { transition: transform 0.25s ease, opacity 0.2s ease; transform-box: view-box; transform-origin: 12px 12px; }
.botao-menu[aria-expanded='true'] :deep(path:nth-child(1)) { transform: translateY(6px) rotate(45deg); }
.botao-menu[aria-expanded='true'] :deep(path:nth-child(2)) { opacity: 0; }
.botao-menu[aria-expanded='true'] :deep(path:nth-child(3)) { transform: translateY(-6px) rotate(-45deg); }

/* Mudança de página: a nova página aparece suavemente. A antiga sai logo, para não se poder
   carregar numa ligação de uma página que já está a desaparecer. */
.pagina-enter-active { transition: opacity 0.2s ease, transform 0.2s ease; }
.pagina-enter-from { opacity: 0; transform: translateY(6px); }

/* Telemóvel e tablet: barra no topo com o botão do menu à esquerda.
   Aberto, o menu ocupa o ecrã todo: não fica nada por baixo. */
@media (max-width: 991.98px) {
  .disposicao {
    --lado-dir: max(0.5rem, env(safe-area-inset-right)); --lado-esq: max(0.5rem, env(safe-area-inset-left));
    flex-direction: column; gap: 0.5rem;
    padding: 0.5rem var(--lado-dir) calc(0.5rem + env(safe-area-inset-bottom)) var(--lado-esq);
    /* A altura que se vê: no Safari do iPhone, 100vh conta também com as barras do browser, e uma página curta
       deslizava sem precisar, com o título a fugir para baixo da barra */
    min-height: 100dvh;
  }
  /* A barra fica sempre à vista ao deslizar e nunca por baixo da barra de estado do iPhone */
  .lateral {
    width: auto; height: auto; position: sticky; top: 0; z-index: 1030; overflow: visible; border-radius: 0 0 14px 14px;
    background: var(--ge-lateral-barra);
    /* 1 rem de lado: o logótipo fica alinhado com o conteúdo da página por baixo */
    /* Pouco espaço por cima do logótipo (0,3 rem), mais a barra de estado do iPhone quando a há */
    /* De ponta a ponta: com margens dos lados, viam-se duas tiras claras entre a barra e a borda do iPhone */
    margin: -0.5rem calc(-1 * var(--lado-dir)) 0 calc(-1 * var(--lado-esq));
    padding: calc(0.3rem + env(safe-area-inset-top)) max(1rem, env(safe-area-inset-right)) 0.6rem max(1rem, env(safe-area-inset-left));
    box-shadow: 0 4px 14px rgb(0 0 0 / 12%);
  }
  .area { border-radius: 14px; }
  .lateral-corpo { display: none; padding-top: 1rem; }
  .lateral.aberta {
    background: var(--ge-lateral); position: fixed; inset: 0; z-index: 1050; height: 100vh; height: 100dvh; margin: 0; border-radius: 0; overflow-y: auto;
    padding: calc(0.3rem + env(safe-area-inset-top)) 1rem calc(1rem + env(safe-area-inset-bottom));
    animation: menu-entra 0.22s ease;
  }
  .lateral.aberta .lateral-corpo { display: flex; }
  .lateral.aberta :deep(.menu-ligacao) { min-height: 52px; font-size: 1rem; }
  /* Na barra do telemóvel, os logótipos ficam grandes sem empurrar os botões */
  .marca { gap: 0.35rem; }
  /* Até 67 px e 31 px; em ecrãs estreitos encolhem um pouco para os botões do menu e da pesquisa caberem */
  .marca-simbolo { width: clamp(48px, 17vw, 67px); height: clamp(48px, 17vw, 67px); border-radius: 15px; }
  .marca-nome { font-size: clamp(1.4rem, 7.2vw, 1.95rem); }
}
@keyframes menu-entra { from { opacity: 0; transform: translateX(-16px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .lateral.aberta { animation: none; } }
@media print {
  .disposicao { padding: 0; background: none; }
  .area { border: 0; background: none; }
}
</style>
