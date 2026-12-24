<script setup>
import { TENTATIVAS } from '@/util/bloqueio.js';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { useAccao } from '@/composables/usePedido.js';
import { PERFIS_ENTRADA, ORDEM_ENTRADA, perfilLembrado, lembrarPerfil } from '@/util/perfisEntrada.js';
import { lembrarEntradaPlataforma } from '@/util/entradaPlataforma.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import MarcaPJ from '@/components/MarcaPJ.vue';
import ContactosRodape from '@/components/ContactosRodape.vue';
import CarrosselPerfis from '@/components/entrada/CarrosselPerfis.vue';
import FaixaMovel from '@/components/entrada/FaixaMovel.vue';
import SeccoesApresentacao from '@/components/entrada/SeccoesApresentacao.vue';
import EscolherPerfil from '@/components/entrada/EscolherPerfil.vue';
import AjudaAcesso from '@/components/entrada/AjudaAcesso.vue';
import { vOnda } from '@/directivas/onda.js';

// Página de entrada do PJschool: landing page (carrossel dos perfis, faixas em movimento, funcionalidades,
// como funciona e chamadas para acção) e o formulário de entrada, que é o mesmo para todos os perfis.
const auth = useAutenticacao();
const route = useRoute();
const router = useRouter();
// O QR das folhas de acesso abre aqui com o utilizador escrito (?perfil=aluno&u=LDA-101-0008)
const email = ref(typeof route.query.u === 'string' ? route.query.u.slice(0, 120) : '');
const palavraPasse = ref('');
const campoEmail = ref(null);
const { ocupado, erro, correr } = useAccao();

const pedido = typeof route.query.perfil === 'string' && PERFIS_ENTRADA[route.query.perfil] ? route.query.perfil : null;
const perfil = ref(pedido ?? perfilLembrado());
const p = computed(() => PERFIS_ENTRADA[perfil.value] ?? null);

// Vai directo ao formulário quando há um destino (sessão terminada, ligação directa) ou quando é pedido
const destino = typeof route.query.r === 'string' && route.query.r.startsWith('/') ? route.query.r : '/';
const directo = Boolean(pedido || route.query.expirou || route.query.bloqueio || route.query.passo === 'formulario' || destino !== '/');
const passo = ref(directo ? 'formulario' : 'apresentacao');
// No formulário sem perfil escolhido (ligação directa num aparelho novo), abre-se logo a escolha
const escolher = ref(directo && !perfil.value);
// Uma ligação com ?perfil= aberta já no ecrã de entrada também muda o perfil
watch(() => route.query.perfil, (novo) => {
  if (typeof novo === 'string' && PERFIS_ENTRADA[novo]) { erro.value = null; perfil.value = novo; passo.value = 'formulario'; }
});
/** A conta existe mas é de outro perfil (a API diz qual é a opção certa). */
const perfilDiferente = computed(() => erro.value?.codigo === 'PERFIL_DIFERENTE');
/** Email ou palavra-passe errados: lembra quem cria a conta deste perfil. */
const semConta = computed(() => erro.value?.estado === 401 && p.value);
/** O encarregado entra com o número de telemóvel, ou, sem telemóvel, com o utilizador gerado pela escola (LDA-101-0008-01). */
const encarregado = computed(() => perfil.value === 'encarregado');
/** O aluno entra com o n.º de processo (ou com o email, se a escola o registou). */
const aluno = computed(() => perfil.value === 'aluno');
/** Encarregado e aluno recebem da escola a conta já activa e recuperam a palavra-passe sozinhos. */
const comCodigo = computed(() => encarregado.value || aluno.value);
const quem = computed(() => (aluno.value ? { quem: 'aluno' } : {}));
// A equipa da escola entra com o utilizador gerado pelo director (4 números) ou com o telemóvel (sem o +244)
const rotuloCampo = computed(() => (encarregado.value ? 'Telemóvel ou utilizador' : aluno.value ? 'N.º de processo ou email' : 'Utilizador, telemóvel ou email'));
const exemploCampo = computed(() => (encarregado.value ? '923 456 789' : aluno.value ? 'LDA-101-0008' : '4827, 923 456 789 ou nome@escola.ao'));
const ajuda = ref(null); // perfil cuja ajuda «Como aceder» está aberta
const menuAberto = ref(false);

function entrarComo(chave) {
  if (perfil.value !== chave) erro.value = null; // a mensagem era do perfil anterior
  perfil.value = chave;
  lembrarPerfil(chave);
  escolher.value = false;
  ajuda.value = null;
  menuAberto.value = false;
  passo.value = 'formulario';
  window.scrollTo({ top: 0 });
}
function abrirAjuda(chave) { menuAberto.value = false; ajuda.value = chave; }
/** Leva a uma secção da página (o router usa o # das ligações, por isso não há âncoras). */
async function irPara(id) {
  menuAberto.value = false;
  if (passo.value !== 'apresentacao') { passo.value = 'apresentacao'; await nextTick(); }
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function iniciarSessao() { menuAberto.value = false; escolher.value = true; }

// O cursor vai para o email assim que o formulário aparece
watch(campoEmail, (el) => { if (el && !ajuda.value && !escolher.value) nextTick(() => el.focus()); });
// Menu do telemóvel em ecrã inteiro: a página por baixo não desliza
watch(menuAberto, (v) => document.documentElement.classList.toggle('menu-aberto', v));

// Cabeçalho sólido depois de descer; secções aparecem ao entrar no ecrã
const desceu = ref(false);
const aoRolar = () => { desceu.value = window.scrollY > 24; };
let observador = null;
function observar() {
  observador?.disconnect();
  if (!('IntersectionObserver' in window)) return;
  observador = new IntersectionObserver((entradas) => {
    for (const e of entradas) if (e.isIntersecting) { e.target.classList.add('visivel'); observador.unobserve(e.target); }
  }, { threshold: 0.12 });
  document.querySelectorAll('.revelar').forEach((el) => observador.observe(el));
}
watch(passo, async (v) => { if (v === 'apresentacao') { await nextTick(); observar(); } });
const fecharComEsc = (e) => { if (e.key === 'Escape') menuAberto.value = false; };
onMounted(() => {
  window.addEventListener('scroll', aoRolar, { passive: true });
  document.addEventListener('keydown', fecharComEsc);
  observar();
});
onBeforeUnmount(() => {
  window.removeEventListener('scroll', aoRolar);
  document.removeEventListener('keydown', fecharComEsc);
  observador?.disconnect();
  document.documentElement.classList.remove('menu-aberto');
});

async function entrar() {
  // Entra-se sempre por um perfil: sem ele, pede-se primeiro a escolha
  if (!perfil.value) { escolher.value = true; return; }
  await correr(() => auth.entrar(email.value, palavraPasse.value, perfil.value));
  if (erro.value) return;
  lembrarPerfil(perfil.value); // da próxima vez, o formulário abre já com este perfil
  lembrarEntradaPlataforma(false); // quem entrou foi uma conta da escola: os regressos vêm para este ecrã
  router.push(destino);
}

const SECCOES = [
  { id: 'perfis', texto: 'Perfis' },
  { id: 'funcionalidades', texto: 'Funcionalidades' },
  { id: 'como-funciona', texto: 'Como funciona' },
];
const FAIXA_1 = ['Avaliação contínua AV1–AV5', 'MAC calculado', 'Prova do professor', 'Prova trimestral', 'Mini-pautas em PDF',
  'Conselho de notas', 'Ranking da turma', 'Mapa geral'];
const FAIXA_2 = ['Matrículas', 'Propinas e recibos', 'Faltas por aula', 'Faltas vermelhas', 'Carga horária',
  'Declarações e certificados', 'Portal do encarregado', 'Auditoria'];
</script>

<template>
  <div class="pagina-entrada">
    <!-- Cabeçalho: botão do menu à esquerda, marca, secções (computador) e «Iniciar sessão» -->
    <header class="cabecalho" :class="{ solido: desceu || passo === 'formulario' }">
      <button v-onda type="button" class="botao-menu d-lg-none" aria-controls="menu-entrada" :aria-expanded="menuAberto"
              aria-label="Abrir o menu" @click="menuAberto = true">
        <IconeMenu nome="menu" :tamanho="22" />
      </button>
      <button type="button" class="marca" @click="irPara('inicio')">
        <span class="marca-simbolo"><MarcaPJ :tamanho="87" /></span><span class="marca-palavra"><span class="visually-hidden">PJ</span><span class="marca-school">school</span></span>
      </button>
      <nav class="navegacao d-none d-lg-flex" aria-label="Secções">
        <button v-for="s in SECCOES" :key="s.id" type="button" @click="irPara(s.id)">{{ s.texto }}</button>
      </nav>
      <button type="button" class="btn btn-amarelo ms-auto botao-iniciar" aria-label="Iniciar sessão" @click="iniciarSessao">
        <span class="d-none d-sm-inline">Iniciar sessão</span><span class="d-sm-none">Entrar</span>
      </button>
    </header>

    <!-- Menu do telemóvel: ocupa o ecrã todo, não fica nada por baixo -->
    <Transition name="menu">
      <div v-if="menuAberto" id="menu-entrada" class="menu-ecra" role="dialog" aria-modal="true" aria-label="Menu">
        <div class="menu-topo">
          <button type="button" class="botao-menu" aria-label="Fechar o menu" @click="menuAberto = false">✕</button>
          <span class="marca"><span class="marca-simbolo"><MarcaPJ :tamanho="87" /></span><span><span class="visually-hidden">PJ</span><span class="marca-school">school</span></span></span>
        </div>
        <nav aria-label="Secções" class="menu-seccoes">
          <button v-for="s in SECCOES" :key="s.id" type="button" @click="irPara(s.id)">{{ s.texto }}</button>
        </nav>
        <p class="menu-rotulo">Entrar como</p>
        <div class="menu-perfis">
          <button v-for="chave in ORDEM_ENTRADA" :key="chave" type="button" @click="entrarComo(chave)">
            <IconeMenu :nome="PERFIS_ENTRADA[chave].icone" :tamanho="18" />{{ PERFIS_ENTRADA[chave].nome }}
          </button>
        </div>
      </div>
    </Transition>

    <!-- ============================================================ Landing page -->
    <template v-if="passo === 'apresentacao'">
      <section id="inicio" class="heroi">
        <svg class="circulos" width="640" height="640" viewBox="0 0 640 640" fill="none" stroke="currentColor" aria-hidden="true">
          <circle cx="320" cy="320" r="90" /><circle cx="320" cy="320" r="160" /><circle cx="320" cy="320" r="230" /><circle cx="320" cy="320" r="300" />
        </svg>
        <h1 class="visually-hidden">PJschool: gestão escolar para Angola</h1>
        <CarrosselPerfis :inicial="perfil" @entrar="entrarComo" @ajuda="abrirAjuda" />
      </section>

      <section class="faixas" aria-label="O que o PJschool faz">
        <FaixaMovel :itens="FAIXA_1" sentido="esquerda" :duracao="45" />
        <FaixaMovel :itens="FAIXA_2" sentido="direita" :duracao="50" />
      </section>

      <!-- Perfis, funcionalidades, factos e como funciona -->
      <SeccoesApresentacao @entrar="entrarComo" @ajuda="abrirAjuda" />

      <section class="cta-final revelar">
        <h2>Pronto para entrar?</h2>
        <p>Use o utilizador e a palavra-passe que recebeu da escola.</p>
        <div class="d-flex flex-wrap justify-content-center gap-2">
          <button type="button" class="btn btn-amarelo btn-lg" @click="iniciarSessao">Iniciar sessão</button>
          <button type="button" class="btn btn-outline-light btn-lg" @click="irPara('perfis')">Ver os perfis</button>
        </div>
      </section>

      <footer class="rodape-landing">
        <span class="marca marca-rodape"><span class="marca-simbolo"><MarcaPJ :tamanho="24" /></span><span><span class="visually-hidden">PJ</span><span class="marca-school">school</span></span></span>
        <span class="small">Gestão escolar para Angola</span>
        <RouterLink :to="{ name: 'privacidade' }" class="small">Política de privacidade</RouterLink>
        <ContactosRodape class="small w-100" />
      </footer>
    </template>

    <!-- ============================================================ Formulário -->
    <section v-else class="palco-formulario">
      <div class="cartao-entrar">
        <button v-if="!route.query.expirou" type="button" class="btn btn-link btn-sm px-0 mb-2 voltar" @click="passo = 'apresentacao'">&larr; Voltar</button>
        <div class="d-flex flex-wrap align-items-center gap-3 mb-4">
          <span class="icone-perfil" aria-hidden="true"><IconeMenu :nome="p?.icone ?? 'escola'" :tamanho="70" /></span>
          <div class="flex-grow-1">
            <h1 class="h3 mb-0">Entrar</h1>
            <p class="text-body-secondary mb-0">{{ p ? `Como ${p.rotulo.toLowerCase()}` : 'Escolha primeiro o seu perfil.' }}</p>
          </div>
          <button type="button" class="btn btn-sm btn-outline-primary" @click="escolher = true">Mudar</button>
        </div>
        <div v-if="route.query.bloqueio === 'tentativas'" class="alert alert-warning py-2" role="status">
          O PIN foi errado {{ TENTATIVAS }} vezes e a sessão terminou. Entre com a palavra-passe e escolha um PIN novo.
        </div>
        <div v-else-if="route.query.bloqueio" class="alert alert-info py-2" role="status">
          Entre com a palavra-passe para escolher um PIN novo.
        </div>
        <div v-else-if="route.query.expirou" class="alert alert-warning py-2" role="status">A sessão terminou. Entre de novo.</div>
        <form novalidate @submit.prevent="entrar">
          <div class="mb-3">
            <label for="email" class="form-label fw-semibold">{{ rotuloCampo }}</label>
            <input id="email" ref="campoEmail" v-model.trim="email" type="text" class="form-control form-control-lg"
                   :inputmode="encarregado ? 'email' : undefined" autocomplete="username" :autocapitalize="aluno ? 'characters' : 'none'"
                   :placeholder="exemploCampo" required />
          </div>
          <div class="mb-4">
            <label for="palavra-passe" class="form-label fw-semibold">Palavra-passe</label>
            <input id="palavra-passe" v-model="palavraPasse" type="password" class="form-control form-control-lg"
                   autocomplete="current-password" required />
          </div>
          <MensagemAccao :erro="erro" />
          <button v-if="perfilDiferente" type="button" class="btn btn-outline-primary w-100 mb-3" @click="escolher = true">Escolher outro perfil</button>
          <div v-if="semConta && !perfilDiferente && !comCodigo" class="aviso-entrada mb-3" role="status">
            <strong>Ainda não tem conta?</strong> {{ p.passos[0] }}
            <button type="button" class="btn btn-link btn-sm p-0 align-baseline" @click="abrirAjuda(perfil)">Saber mais</button>
          </div>
          <button type="submit" class="btn btn-primary btn-lg w-100" :disabled="ocupado || !email || !palavraPasse">
            <span v-if="ocupado" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>Entrar
          </button>
        </form>
        <nav v-if="comCodigo" class="ligacoes-encarregado mt-4" :aria-label="aluno ? 'Acesso do aluno' : 'Acesso do encarregado'">
          <button type="button" class="ligacao-ee text-start" data-primeiro-acesso @click="abrirAjuda(perfil)">
            <strong>Primeiro acesso</strong>
            <span>{{ aluno ? 'Entra com o n.º de processo e a palavra-passe da folha da escola' : 'Entre com o telemóvel e a palavra-passe que a escola lhe deu' }}</span>
          </button>
          <RouterLink v-if="encarregado" :to="{ name: 'pedir-acesso' }" class="ligacao-ee">
            <strong>Ainda não tenho acesso</strong><span>Pedir o acesso à secretaria</span>
          </RouterLink>
          <button v-else type="button" class="ligacao-ee text-start" @click="abrirAjuda('aluno')">
            <strong>Ainda não tenho a folha</strong><span>Pede-a à secretaria ou ao teu director de turma</span>
          </button>
          <RouterLink :to="{ name: 'recuperar', query: quem }" class="ligacao-ee">
            <strong>Esqueci a palavra-passe</strong><span>Com o código de recuperação</span>
          </RouterLink>
          <RouterLink v-if="encarregado" :to="{ name: 'esqueci-palavra-passe' }" class="ligacao-ee" data-esqueci-email>
            <strong>Perdi também o código</strong><span>Recuperar pelo email confirmado</span>
          </RouterLink>
        </nav>
        <div v-else class="small text-body-secondary text-center mt-4 vstack gap-1">
          <RouterLink :to="{ name: 'esqueci-palavra-passe' }" class="fw-semibold" data-esqueci-email>Esqueci a palavra-passe</RouterLink>
          <span>
            Primeiro acesso?
            <button type="button" class="btn btn-link btn-sm p-0 align-baseline" @click="perfil ? abrirAjuda(perfil) : (escolher = true)">Como aceder</button>
          </span>
        </div>
      </div>
      <div class="rodape-formulario d-flex flex-wrap justify-content-center gap-2 column-gap-3">
        <RouterLink :to="{ name: 'privacidade' }" class="rodape-formulario">Política de privacidade</RouterLink>
        <ContactosRodape />
      </div>
    </section>

    <!-- Escolha do perfil -->
    <EscolherPerfil :aberta="escolher" :perfil="perfil" @escolher="entrarComo" @fechar="escolher = false" />

    <!-- Como aceder -->
    <AjudaAcesso :perfil="ajuda" @entrar="entrarComo" @fechar="ajuda = null" />
  </div>
</template>

<style scoped>
.ligacoes-encarregado { display: grid; gap: 0.5rem; }
.ligacao-ee {
  display: flex; flex-direction: column; padding: 0.6rem 0.85rem; border-radius: 0.75rem; border: 1px solid var(--ge-borda, #dbe3ee);
  text-decoration: none; color: inherit; background: none; width: 100%; transition: border-color 0.15s, background 0.15s;
}
.ligacao-ee:hover, .ligacao-ee:focus-visible { border-color: var(--ge-azul); background: #f3f7fc; }
.ligacao-ee strong { color: var(--bs-primary); font-size: 0.9375rem; }
.ligacao-ee span { font-size: 0.8125rem; color: var(--bs-secondary-color); }
/* Medidas da barra de cima, numa só fonte: o tamanho do logótipo e a margem dos cartões por baixo.
   A barra fica alinhada com a borda dos cartões (heroi, factos, formulário) e a sua altura acompanha o logótipo. */
.pagina-entrada {
  min-height: 100vh; min-height: 100dvh; background: var(--ge-moldura);
  --logo: 116px; --margem: 0.75rem; --barra-y: 0.75rem; --barra-topo: 0.4rem;
  --altura-barra: calc(var(--logo) + var(--barra-topo) + var(--barra-y));
}

/* Cabeçalho fixo no topo */
.cabecalho {
  position: sticky; top: 0; z-index: 1030; display: flex; align-items: center; gap: 0.75rem;
  /* Pouco espaço por cima do logótipo; no iPhone com a aplicação no ecrã principal, nunca por baixo da barra de estado */
  min-height: var(--altura-barra);
  padding: max(var(--barra-topo), env(safe-area-inset-top)) var(--margem) var(--barra-y); background: var(--ge-azul-fundo); color: #fff;
  transition: box-shadow 0.2s ease;
}
.cabecalho.solido { box-shadow: 0 6px 24px rgba(10, 22, 42, 0.25); }
.marca {
  display: inline-flex; align-items: center; gap: 0.4rem; border: 0; background: none; padding: 0; color: inherit;
  font-family: var(--bs-body-font-family); font-weight: 800; font-size: 2rem; line-height: 1;
}
/* A palavra «school» centrada na vertical com o logótipo (sem o espaço extra da linha de texto) */
.marca-palavra { display: inline-block; line-height: 1; padding-top: 0.08em; }
/* Logótipo grande (116 px, antes 68 e 40); o símbolo acompanha a caixa */
.marca-simbolo {
  width: var(--logo); height: var(--logo); border-radius: calc(var(--logo) * 0.22); background: #101729;
  display: flex; align-items: center; justify-content: center; flex: none;
}
.marca-simbolo svg { width: 75%; height: 75%; }
.marca-school { color: var(--ge-amarelo); }
.botao-menu {
  width: 44px; height: 44px; flex: none; border: 1px solid rgba(255, 255, 255, 0.25); border-radius: 10px;
  background: transparent; color: #fff; display: inline-flex; align-items: center; justify-content: center; font-size: 1.1rem;
}
.navegacao { gap: 0.25rem; margin-left: 1.5rem; }
.navegacao button { border: 0; background: none; color: #d5deec; font-weight: 600; padding: 0.5rem 0.85rem; border-radius: 8px; }
.navegacao button:hover { color: #fff; background: rgba(255, 255, 255, 0.08); }

/* Menu do telemóvel em ecrã inteiro */
.menu-ecra {
  position: fixed; inset: 0; z-index: 1055; overflow-y: auto; color: #fff;
  background: var(--ge-azul-fundo);
  padding: calc(0.75rem + env(safe-area-inset-top)) 1.25rem calc(1.5rem + env(safe-area-inset-bottom));
}
.menu-topo { display: flex; align-items: center; gap: 0.75rem; margin-bottom: 2rem; }
.menu-seccoes { display: flex; flex-direction: column; gap: 0.25rem; }
.menu-seccoes button {
  border: 0; background: none; color: #fff; text-align: left; font-family: var(--bs-body-font-family); font-weight: 800;
  font-size: 1.6rem; padding: 0.6rem 0; border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}
.menu-rotulo { margin: 2rem 0 0.75rem; font-size: 0.8125rem; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ge-amarelo-texto); }
.menu-perfis { display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem; }
.menu-perfis button {
  display: flex; align-items: center; gap: 0.6rem; padding: 0.9rem 1rem; border-radius: 0.9rem; font-weight: 600;
  border: 1px solid rgba(255, 255, 255, 0.18); background: rgba(255, 255, 255, 0.06); color: #fff; text-align: left;
}
.menu-perfis svg { color: var(--ge-amarelo); flex: none; }
.menu-enter-active, .menu-leave-active { transition: opacity 0.2s ease, transform 0.2s ease; }
.menu-enter-from, .menu-leave-to { opacity: 0; transform: translateX(-16px); }

/* Topo: carrossel dos perfis */
.heroi {
  position: relative; overflow: hidden; color: #fff; margin: var(--margem); border-radius: 18px; padding: 2.5rem 1.25rem 2rem;
  background: radial-gradient(120% 90% at 85% 10%, #1565c0 0%, #0d47a1 60%, #0a3680 100%);
}
@media (min-width: 992px) { .heroi { padding: 3.5rem 2rem 2.5rem; } }
.circulos { position: absolute; right: -200px; bottom: -220px; opacity: 0.07; pointer-events: none; }

.faixas { display: grid; gap: 0.75rem; padding: 1.5rem 0; }

/* As secções do meio (perfis, funcionalidades, factos, como funciona) estão em entrada/SeccoesApresentacao.vue. Chamada final: */
.cta-final {
  margin: 0 var(--margem); padding: 3.5rem 1.25rem; border-radius: 18px; text-align: center; color: #fff;
  background: linear-gradient(135deg, var(--ge-azul) 0%, #0d47a1 100%);
}
.cta-final h2 { font-family: var(--bs-body-font-family); font-weight: 800; font-size: clamp(1.8rem, 4vw, 2.6rem); color: #fff; }
.cta-final p { color: #e3f2fd; margin-bottom: 1.5rem; }

.rodape-landing { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 2rem 1.5rem; color: var(--bs-secondary-color); }
.marca-rodape { color: var(--bs-primary); font-size: 1rem; }
.marca-rodape .marca-simbolo { width: 32px; height: 32px; border-radius: 9px; }

/* Secções que aparecem ao descer a página */
.revelar { opacity: 0; transform: translateY(18px); transition: opacity 0.6s ease, transform 0.6s ease; }
.revelar.visivel { opacity: 1; transform: none; }

/* Formulário */
.palco-formulario {
  position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.5rem;
  min-height: calc(100vh - var(--altura-barra) - 2 * var(--margem)); min-height: calc(100dvh - var(--altura-barra) - 2 * var(--margem)); margin: var(--margem); padding: 2rem 1rem; border-radius: 18px;
  background: radial-gradient(120% 90% at 85% 10%, #1565c0 0%, #0d47a1 60%, #0a3680 100%);
}
.cartao-entrar { width: 100%; max-width: 27rem; padding: 2rem; border-radius: 1.25rem; background: var(--bs-body-bg); box-shadow: 0 24px 60px rgba(0, 0, 0, 0.25); }
.voltar { text-decoration: none; font-weight: 600; }
/* Ícone do cartão «Entrar» grande (139 px, antes 82 e 48) */
.icone-perfil {
  display: inline-flex; align-items: center; justify-content: center; width: 8.7rem; height: 8.7rem; border-radius: 2rem;
  background: var(--ge-amarelo); color: #0d2a52; flex: none;
}
.rodape-formulario { color: #e3f2fd; font-size: 0.8125rem; }
.aviso-entrada { font-size: 0.875rem; padding: 0.6rem 0.85rem; border-radius: 0.75rem; background: var(--bs-tertiary-bg); border: 1px solid var(--bs-border-color); }

/* As janelas «Aceder como» e «Como aceder» estão em entrada/EscolherPerfil.vue e entrada/AjudaAcesso.vue */

@media (max-width: 575.98px) {
  /* Telemóvel: logótipo até 116 px (só encolhe abaixo de 415 px de largura), a palavra PJschool volta ao lado dele
     e o botão diz só «Entrar». A barra e os cartões têm a mesma margem de 0,5 rem. */
  .pagina-entrada { --logo: clamp(92px, 28vw, 116px); --margem: 0.5rem; --barra-y: 0.5rem; --barra-topo: 0.2rem; }
  .cabecalho { gap: 0.5rem; }
  .cabecalho .btn { padding: 0.45rem 0.8rem; font-size: 0.9375rem; white-space: nowrap; }
  .marca:not(.marca-rodape) { font-size: clamp(1.5rem, 7.5vw, 2rem); gap: 0.35rem; }
  .menu-topo { --logo: 96px; }
  /* No cartão, o ícone fica a cerca de 100 px; se o botão «Mudar» não couber, passa para a linha de baixo */
  .icone-perfil { width: clamp(5.1rem, 28vw, 8.7rem); height: clamp(5.1rem, 28vw, 8.7rem); border-radius: 1.6rem; }
  .cartao-entrar { padding: 1.5rem; }
}
@media (prefers-reduced-motion: reduce) {
  .revelar { opacity: 1; transform: none; transition: none; }
  .menu-enter-active, .menu-leave-active { transition: none; }
}
</style>
