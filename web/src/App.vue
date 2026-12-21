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
import EcraBloqueio from '@/components/EcraBloqueio.vue';
import ContactosRodape from '@/components/ContactosRodape.vue';
import { contarFila } from '@/offline/fila.js';
import { gruposMenu } from '@/util/menu.js';
import { usePortal } from '@/stores/portal.js';
import { api } from '@/api/cliente.js';
import { chaveEcra } from '@/util/ecra.js';
import { useLogotipo } from '@/composables/useLogotipo.js';

const auth = useAutenticacao();
// Com logótipo, a escola aparece com ele no lugar do símbolo do PJschool
const { imagem: logotipo } = useLogotipo();
const route = useRoute();
const router = useRouter();

// Menu conforme o perfil, definido num só sítio (util/menu.js); a API volta a verificar as permissões
// No portal, o menu acompanha o educando escolhido: sem Propinas se a escola não as mostra, e o nome das notas
const portal = usePortal();
const grupos = computed(() => (!auth.autenticado || auth.trocaPendente ? []
  : gruposMenu(auth.perfil, {
    ehDirectorTurma: auth.ehDirectorTurma,
    propinas: !portal.resumo || portal.resumo.financas !== null,
    avaliacao: portal.resumo?.tipo,
  })));

// Pedidos de acesso ao portal por tratar: o número aparece no menu (conta-se ao entrar e ao sair da página dos pedidos)
const verPedidos = computed(() => auth.autenticado && !auth.trocaPendente
  && ['director', 'subdirector_administrativo', 'secretaria'].includes(auth.perfil));
const pedidosAcesso = ref(0);
async function contarPedidosAcesso() {
  if (!verPedidos.value) { pedidosAcesso.value = 0; return; }
  try { pedidosAcesso.value = (await api.get('/pedidos-acesso')).length; } catch { /* sem rede: fica o número anterior */ }
}
watch(verPedidos, contarPedidosAcesso, { immediate: true });
watch(() => route.name, (novo, antigo) => { if (antigo === 'acessos-portal' || novo === 'inicio') contarPedidosAcesso(); });

// Pesquisa rápida de alunos: para quem trabalha com as fichas (o professor não pesquisa a escola toda)
const pesquisaAlunos = computed(() => !auth.trocaPendente
  && ['director', 'subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador'].includes(auth.perfil));
const pesquisa = ref(null);
// No telemóvel, a lupa da barra de cima abre o menu já com a caixa de pesquisa pronta a escrever
async function abrirPesquisa() {
  menuAberto.value = true;
  await nextTick();
  pesquisa.value?.focar();
}

const iniciais = computed(() => (auth.utilizador?.nome ?? '')
  .split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase());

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

  <!-- Bloqueio do aparelho: por cima de tudo, e a aplicação por baixo fica inactiva (não perde o que se escrevia) -->
  <EcraBloqueio v-if="auth.ecraBloqueio" :key="auth.ecraBloqueio" :modo="auth.ecraBloqueio" />

  <div v-if="auth.autenticado" class="disposicao" :inert="auth.ecraBloqueio ? true : undefined"
       :aria-hidden="auth.ecraBloqueio ? 'true' : undefined">
    <aside class="lateral" :class="{ aberta: menuAberto }" data-bs-theme="dark">
      <div class="lateral-topo">
        <!-- O botão do menu fica à esquerda, antes da marca -->
        <button v-onda class="botao-menu d-lg-none" type="button" aria-controls="menu" :aria-expanded="menuAberto"
                :aria-label="menuAberto ? 'Fechar o menu' : 'Abrir o menu'" @click="menuAberto = !menuAberto">
          <IconeMenu nome="menu" :tamanho="22" />
        </button>
        <RouterLink class="marca" :to="{ name: 'inicio' }">
          <span v-if="logotipo" class="marca-simbolo marca-logotipo"><img :src="logotipo" :alt="`Logótipo de ${auth.utilizador.escola?.nome ?? 'escola'}`" /></span>
          <span v-else class="marca-simbolo"><MarcaPJ :tamanho="58" /></span>
          <span class="marca-texto">
            <span class="marca-nome">PJ<span class="marca-school">school</span></span>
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
        <nav aria-label="Menu principal">
          <div v-for="g in grupos" :key="g.titulo ?? 'menu'" class="menu-grupo">
            <p v-if="g.titulo" :id="`grupo-${g.itens[0].nome}`" class="menu-grupo-titulo">{{ g.titulo }}</p>
            <ul class="menu-lateral" :aria-labelledby="g.titulo ? `grupo-${g.itens[0].nome}` : undefined">
              <li v-for="item in g.itens" :key="item.nome">
                <!-- O Início do portal é a página-mãe das outras: fica activo só nele -->
                <RouterLink v-onda class="menu-ligacao" :active-class="item.nome === 'portal' ? '' : 'activa'" exact-active-class="activa"
                            :to="{ name: item.nome }">
                  <IconeMenu :nome="item.nome" />{{ item.texto }}
                  <span v-if="item.nome === 'mestre' && auth.mestre" class="badge rounded-pill text-bg-warning ms-auto">Activo</span>
                  <span v-if="item.nome === 'acessos-portal' && pedidosAcesso" class="badge rounded-pill text-bg-warning ms-auto"
                        :aria-label="`${pedidosAcesso} por tratar`">{{ pedidosAcesso }}</span>
                  <span v-if="item.nome === 'portal-avisos' && portal.naoLidos" class="badge rounded-pill text-bg-danger ms-auto"
                        :aria-label="`${portal.naoLidos} por ler`">{{ portal.naoLidos }}</span>
                </RouterLink>
              </li>
            </ul>
          </div>
        </nav>

        <div class="utilizador">
          <RouterLink :to="{ name: 'perfil' }" class="utilizador-perfil d-flex align-items-center gap-2 mb-2" title="O meu perfil">
            <span class="avatar" aria-hidden="true">{{ iniciais }}</span>
            <span class="utilizador-texto">
              <strong>{{ auth.utilizador.nome }}</strong>
              <span>{{ NOMES_PERFIL[auth.perfil] }}</span>
            </span>
          </RouterLink>
          <div class="d-flex gap-2">
            <RouterLink v-if="!auth.senhaGerida" v-onda class="btn btn-sm btn-outline-light flex-fill d-inline-flex align-items-center justify-content-center gap-1"
                        :to="{ name: 'trocar-palavra-passe' }"><IconeMenu nome="chave" :tamanho="15" />Palavra-passe</RouterLink>
            <button v-onda type="button" class="btn btn-sm btn-light flex-fill d-inline-flex align-items-center justify-content-center gap-1"
                    @click="sair"><IconeMenu nome="sair" :tamanho="15" />Sair</button>
          </div>
        </div>
      </div>
    </aside>

    <!-- Com o menu do telemóvel aberto, o conteúdo por baixo fica inactivo -->
    <div class="area" :inert="menuAberto || undefined">
      <main id="conteudo" class="container-xxl py-4 px-3 px-lg-4">
        <EstadoLigacao />
        <!-- Transição suave entre páginas: o ecrã é refeito quando muda o caminho (outra turma ou disciplina), não a query -->
        <RouterView v-slot="{ Component, route: r }">
          <Transition name="pagina" mode="out-in">
            <div :key="chaveEcra(r)"><component :is="Component" /></div>
          </Transition>
        </RouterView>
      </main>
      <footer class="container-xxl px-3 px-lg-4 pb-3 small text-body-secondary nao-imprimir d-flex flex-wrap gap-2 column-gap-3">
        <RouterLink :to="{ name: 'privacidade' }" class="link-secondary">Política de privacidade</RouterLink>
        <ContactosRodape />
      </footer>
    </div>
  </div>

  <Notificacoes />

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

.marca { display: flex; align-items: center; gap: 0.75rem; color: #fff; text-decoration: none; min-width: 0; }
.marca-simbolo {
  width: 78px; height: 78px; flex: none; border-radius: 18px; box-shadow: 0 2px 8px rgb(0 0 0 / 18%);
  background: #101729; /* o quadrado azul-noite do ícone do PJschool */
  display: flex; align-items: center; justify-content: center;
}
.marca-school { color: var(--ge-amarelo); }
.marca-logotipo { background: #fff; padding: 4px; overflow: hidden; }
.marca-logotipo img { max-width: 100%; max-height: 100%; object-fit: contain; }
.marca-texto { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; }
/* 36 px em negrito: a marca PJschool bem visível, também sobre o azul claro do topo do menu */
.marca-nome { font-weight: 800; font-size: 2.25rem; letter-spacing: -0.01em; line-height: 1.1; }
/* O símbolo PJ acompanha o tamanho da caixa (também quando a caixa encolhe no telemóvel) */
.marca-simbolo svg { width: 74%; height: 74%; }
/* No computador, com 78 px e 36 px já não cabem lado a lado nos 264 px do menu: o logótipo fica por cima, centrado */
@media (min-width: 992px) {
  .lateral-topo { justify-content: center; }
  .marca { flex-direction: column; gap: 0.5rem; text-align: center; width: 100%; }
  .marca-texto { align-items: center; width: 100%; }
  .marca-escola { max-width: 100%; }
}
.marca-escola { font-size: 0.875rem; color: var(--ge-lateral-texto); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.botao-menu {
  width: 44px; height: 44px; flex: none; border: 1px solid rgba(255, 255, 255, 0.2); border-radius: 10px;
  background: transparent; color: #fff; display: inline-flex; align-items: center; justify-content: center;
}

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

/* Botões do utilizador e do menu também afundam ao carregar */
.utilizador .btn { transition: transform 0.12s ease, background-color 0.2s ease, color 0.2s ease; }
.utilizador .btn:active, .botao-menu:active { transform: scale(0.95); }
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

.utilizador { margin-top: auto; padding: 0.875rem; border-radius: 12px; background: rgba(0, 0, 0, 0.14); }
.avatar {
  width: 36px; height: 36px; flex: none; border-radius: 50%; background: var(--ge-menu-activo); color: var(--ge-azul-profundo);
  font-weight: 700; font-size: 0.8rem; display: flex; align-items: center; justify-content: center;
}
.utilizador-perfil { color: inherit; text-decoration: none; border-radius: 10px; margin: -0.25rem; padding: 0.25rem; transition: background-color 0.2s ease; }
.utilizador-perfil:hover, .utilizador-perfil.router-link-active { background: rgba(255, 255, 255, 0.08); }
.utilizador-texto { display: flex; flex-direction: column; min-width: 0; font-size: 0.8rem; line-height: 1.3; }
.utilizador-texto strong { color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* Telemóvel e tablet: barra no topo com o botão do menu à esquerda.
   Aberto, o menu ocupa o ecrã todo: não fica nada por baixo. */
@media (max-width: 991.98px) {
  .disposicao {
    flex-direction: column; gap: 0.5rem;
    padding: 0.5rem max(0.5rem, env(safe-area-inset-right)) calc(0.5rem + env(safe-area-inset-bottom)) max(0.5rem, env(safe-area-inset-left));
  }
  /* A barra fica sempre à vista ao deslizar e nunca por baixo da barra de estado do iPhone */
  .lateral {
    width: auto; height: auto; position: sticky; top: 0; z-index: 1030; overflow: visible; border-radius: 0 0 14px 14px;
    background: var(--ge-lateral-barra);
    /* 1 rem de lado: o logótipo fica alinhado com o conteúdo da página por baixo */
    /* Pouco espaço por cima do logótipo (0,3 rem), mais a barra de estado do iPhone quando a há */
    margin: -0.5rem 0 0; padding: calc(0.3rem + env(safe-area-inset-top)) 1rem 0.6rem;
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
  .lateral.aberta .menu-ligacao { min-height: 52px; font-size: 1rem; }
  /* Na barra do telemóvel, os logótipos ficam grandes sem empurrar os botões */
  .marca { gap: 0.6rem; }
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
