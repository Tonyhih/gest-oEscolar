<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { useAccao } from '@/composables/usePedido.js';
import { PERFIS_ENTRADA, ORDEM_PERFIS, perfilLembrado, lembrarPerfil } from '@/util/perfisEntrada.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import JanelaModal from '@/components/JanelaModal.vue';

// Entrada em dois passos: escolher o perfil e ver a apresentação; depois o formulário (igual para todos).
const auth = useAutenticacao();
const route = useRoute();
const router = useRouter();
const email = ref('');
const palavraPasse = ref('');
const campoEmail = ref(null);
const { ocupado, erro, correr } = useAccao();

const GENERICO = {
  nome: 'Escolher perfil', rotulo: '', icone: 'escola', titulo: 'Bem-vindo(a)',
  texto: 'Escolha como quer aceder: aluno, professor, encarregado de educação ou escola.', vantagens: [], passos: [],
};
const pedido = typeof route.query.perfil === 'string' && PERFIS_ENTRADA[route.query.perfil] ? route.query.perfil : null;
const perfil = ref(pedido ?? perfilLembrado());
const p = computed(() => PERFIS_ENTRADA[perfil.value] ?? GENERICO);

// Vai directo ao formulário quando há um destino (sessão terminada, ligação directa) ou quando é pedido
const destino = typeof route.query.r === 'string' && route.query.r.startsWith('/') ? route.query.r : '/';
const directo = Boolean(pedido || route.query.expirou || route.query.passo === 'formulario' || destino !== '/');
const passo = ref(directo ? 'formulario' : 'apresentacao');
const escolher = ref(!directo && !perfil.value);
const ajuda = ref(false);

function escolherPerfil(chave) {
  perfil.value = chave;
  lembrarPerfil(chave);
  escolher.value = false;
}
function irParaFormulario() {
  ajuda.value = false;
  passo.value = 'formulario';
}
// O cursor vai para o email assim que o formulário aparece (depois da transição)
watch(campoEmail, (el) => { if (el && !ajuda.value && !escolher.value) nextTick(() => el.focus()); });

async function entrar() {
  await correr(() => auth.entrar(email.value, palavraPasse.value));
  if (erro.value) return;
  if (auth.trocaPendente) return router.push({ name: 'trocar-palavra-passe' });
  router.push(destino);
}
</script>

<template>
  <div class="ecra-entrar">
    <div class="palco">
      <svg class="circulos" width="640" height="640" viewBox="0 0 640 640" fill="none" stroke="currentColor" aria-hidden="true">
        <circle cx="320" cy="320" r="90" /><circle cx="320" cy="320" r="160" /><circle cx="320" cy="320" r="230" /><circle cx="320" cy="320" r="300" />
      </svg>

      <header class="topo">
        <div class="marca"><span class="marca-simbolo"><IconeMenu nome="escola" :tamanho="22" /></span>Gestão Escolar</div>
        <button type="button" class="btn-perfil" :aria-label="`Perfil: ${p.nome}. Mudar de perfil`" @click="escolher = true">
          <IconeMenu :nome="p.icone" :tamanho="16" /><span class="d-none d-sm-inline">{{ p.nome }}</span><span class="mudar">Mudar</span>
        </button>
      </header>

      <div class="centro">
        <Transition name="passo" mode="out-in">
          <!-- Passo 1: apresentação do perfil -->
          <section v-if="passo === 'apresentacao'" :key="'a-' + perfil" class="apresentacao">
            <div class="texto-apresentacao">
              <span class="ilustracao-pequena d-lg-none" aria-hidden="true"><IconeMenu :nome="p.icone" :tamanho="30" /></span>
              <p class="sobretitulo">{{ p.area ?? 'Gestão Escolar' }}</p>
              <h1 class="titulo">{{ p.titulo }}</h1>
              <p class="descricao">{{ p.texto }}</p>
              <div class="botoes">
                <button v-if="perfil" type="button" class="btn btn-amarelo btn-lg" @click="irParaFormulario">Entrar na minha conta</button>
                <button v-else type="button" class="btn btn-amarelo btn-lg" @click="escolher = true">Escolher perfil</button>
                <button v-if="perfil" type="button" class="btn btn-outline-light btn-lg" @click="ajuda = true">Como aceder</button>
              </div>
              <ul v-if="p.vantagens.length" class="vantagens">
                <li v-for="v in p.vantagens" :key="v"><span class="visto" aria-hidden="true">✓</span>{{ v }}</li>
              </ul>
            </div>
            <div class="ilustracao d-none d-lg-flex" aria-hidden="true">
              <span class="anel anel-1"></span><span class="anel anel-2"></span>
              <span class="ilustracao-icone"><IconeMenu :nome="p.icone" :tamanho="72" /></span>
              <span v-for="(v, i) in p.vantagens" :key="v" class="flutuante" :class="`flutuante-${i}`">{{ v }}</span>
            </div>
          </section>

          <!-- Passo 2: formulário -->
          <section v-else key="f" class="cartao-entrar">
            <button v-if="!route.query.expirou" type="button" class="btn btn-link btn-sm px-0 mb-2 voltar" @click="passo = 'apresentacao'">&larr; Voltar</button>
            <div class="d-flex align-items-center gap-3 mb-4">
              <span class="icone-perfil" aria-hidden="true"><IconeMenu :nome="p.icone" :tamanho="24" /></span>
              <div>
                <h1 class="h3 mb-0">Entrar</h1>
                <p class="text-body-secondary mb-0">{{ p.rotulo ? `Como ${p.rotulo.toLowerCase()}` : 'Use as credenciais que recebeu da escola.' }}</p>
              </div>
            </div>
            <div v-if="route.query.expirou" class="alert alert-warning py-2" role="status">A sessão terminou. Entre de novo.</div>
            <form novalidate @submit.prevent="entrar">
              <div class="mb-3">
                <label for="email" class="form-label fw-semibold">Email</label>
                <input id="email" ref="campoEmail" v-model.trim="email" type="email" class="form-control form-control-lg"
                       autocomplete="username" placeholder="nome@escola.ao" required />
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
            <p class="small text-body-secondary text-center mt-4 mb-0">
              Primeiro acesso ou esqueceu-se da palavra-passe?
              <button type="button" class="btn btn-link btn-sm p-0 align-baseline" @click="perfil ? (ajuda = true) : (escolher = true)">Como aceder</button>
            </p>
          </section>
        </Transition>
      </div>

      <footer class="rodape">
        <RouterLink :to="{ name: 'privacidade' }">Política de privacidade</RouterLink>
      </footer>
    </div>

    <!-- Escolha do perfil -->
    <JanelaModal :aberta="escolher" titulo="Aceder à sua conta como:" @fechar="escolher = false">
      <div class="opcoes">
        <button v-for="chave in ORDEM_PERFIS" :key="chave" type="button" class="opcao" :class="{ escolhida: perfil === chave }"
                :aria-pressed="perfil === chave" @click="escolherPerfil(chave)">
          <span class="opcao-icone"><IconeMenu :nome="PERFIS_ENTRADA[chave].icone" :tamanho="22" /></span>
          <span class="opcao-nome">{{ PERFIS_ENTRADA[chave].nome }}</span>
          <span class="opcao-resumo">{{ PERFIS_ENTRADA[chave].resumo }}</span>
        </button>
      </div>
    </JanelaModal>

    <!-- Como aceder -->
    <JanelaModal :aberta="ajuda" :titulo="`Como aceder · ${p.nome}`" @fechar="ajuda = false">
      <ol class="passos">
        <li v-for="(t, i) in p.passos" :key="t"><span class="numero">{{ i + 1 }}</span><span>{{ t }}</span></li>
      </ol>
      <p class="small text-body-secondary">O endereço de entrada é o mesmo para todos: o sistema reconhece o seu perfil pelo email.</p>
      <button type="button" class="btn btn-primary w-100" data-foco @click="irParaFormulario">Entrar na minha conta</button>
    </JanelaModal>
  </div>
</template>

<style scoped>
.ecra-entrar { min-height: 100vh; padding: 0.75rem; background: var(--ge-moldura); display: flex; }
.palco {
  flex: 1; position: relative; overflow: hidden; display: flex; flex-direction: column; border-radius: 16px; color: #fff;
  background: radial-gradient(120% 90% at 85% 10%, #24497f 0%, var(--ge-lateral, #16305a) 55%, #10264a 100%);
}
.circulos { position: absolute; right: -200px; bottom: -220px; opacity: 0.07; pointer-events: none; }

.topo { position: relative; z-index: 1; display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1.25rem 1.5rem; }
.marca { display: flex; align-items: center; gap: 0.7rem; font-family: 'Plus Jakarta Sans', sans-serif; font-weight: 800; font-size: 1.125rem; }
.marca-simbolo {
  width: 42px; height: 42px; border-radius: 12px; background: var(--ge-amarelo); color: #16305a;
  display: flex; align-items: center; justify-content: center; flex: none;
}
.btn-perfil {
  display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.45rem 0.6rem 0.45rem 0.85rem; border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.25); background: rgba(255, 255, 255, 0.08); color: #fff; font-weight: 600; font-size: 0.9rem;
  transition: background-color 0.15s ease;
}
.btn-perfil:hover { background: rgba(255, 255, 255, 0.16); }
.mudar { padding: 0.1rem 0.55rem; border-radius: 999px; background: var(--ge-amarelo); color: #16305a; font-size: 0.75rem; font-weight: 700; }

.centro { position: relative; z-index: 1; flex: 1; display: flex; align-items: center; justify-content: center; padding: 1.5rem; }
.apresentacao { width: 100%; max-width: 72rem; display: grid; grid-template-columns: 1fr; gap: 2rem; align-items: center; }
@media (min-width: 992px) { .apresentacao { grid-template-columns: 1.1fr 0.9fr; padding: 0 2rem; } }
.texto-apresentacao { text-align: center; }
@media (min-width: 992px) { .texto-apresentacao { text-align: left; } }
.ilustracao-pequena {
  display: inline-flex; align-items: center; justify-content: center; width: 4rem; height: 4rem; margin-bottom: 1.25rem;
  border-radius: 1.1rem; background: var(--ge-amarelo); color: #16305a;
}
.sobretitulo { font-size: 0.8125rem; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ge-amarelo); margin: 0; }
.titulo {
  font-family: 'Plus Jakarta Sans', sans-serif; font-size: clamp(2.4rem, 6vw, 3.6rem); line-height: 1.05; font-weight: 800;
  letter-spacing: -0.02em; color: #fff; margin: 0.6rem 0 1rem;
}
.descricao { font-size: 1.125rem; line-height: 1.6; color: #d5deec; max-width: 34rem; margin: 0 auto 2rem; }
@media (min-width: 992px) { .descricao { margin-left: 0; } }
.botoes { display: flex; flex-direction: column; gap: 0.75rem; max-width: 26rem; margin: 0 auto; }
@media (min-width: 576px) { .botoes { flex-direction: row; max-width: none; justify-content: center; } }
@media (min-width: 992px) { .botoes { justify-content: flex-start; } }
.btn-amarelo {
  --bs-btn-bg: var(--ge-amarelo); --bs-btn-border-color: var(--ge-amarelo); --bs-btn-color: #16305a;
  --bs-btn-hover-bg: #f5c25f; --bs-btn-hover-border-color: #f5c25f; --bs-btn-hover-color: #16305a;
  --bs-btn-active-bg: #e0a22e; --bs-btn-active-border-color: #e0a22e; --bs-btn-active-color: #16305a;
  font-weight: 700;
}
.botoes .btn { padding-inline: 1.5rem; }
.vantagens { list-style: none; padding: 0; margin: 2rem 0 0; display: flex; flex-wrap: wrap; gap: 0.6rem 1.5rem; justify-content: center; color: #c9d5e8; font-size: 0.9rem; }
@media (min-width: 992px) { .vantagens { justify-content: flex-start; } }
.vantagens li { display: flex; align-items: center; gap: 0.45rem; }
.visto {
  display: inline-flex; align-items: center; justify-content: center; width: 1.25rem; height: 1.25rem; border-radius: 50%;
  background: rgba(242, 179, 61, 0.2); color: var(--ge-amarelo); font-size: 0.75rem; font-weight: 800;
}

/* Ilustração: o ícone do perfil num quadrado amarelo, com anéis e as vantagens a flutuar */
.ilustracao { position: relative; height: 26rem; align-items: center; justify-content: center; }
.anel { position: absolute; border-radius: 50%; border: 1px solid rgba(255, 255, 255, 0.14); }
.anel-1 { width: 16rem; height: 16rem; }
.anel-2 { width: 24rem; height: 24rem; border-style: dashed; border-color: rgba(242, 179, 61, 0.3); animation: girar 60s linear infinite; }
.ilustracao-icone {
  position: relative; display: flex; align-items: center; justify-content: center; width: 9rem; height: 9rem; border-radius: 2rem;
  background: var(--ge-amarelo); color: #16305a; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.3); transform: rotate(-6deg);
}
.flutuante {
  position: absolute; padding: 0.55rem 0.9rem; border-radius: 0.8rem; font-size: 0.85rem; font-weight: 600; white-space: nowrap;
  background: rgba(255, 255, 255, 0.95); color: #16305a; box-shadow: 0 12px 30px rgba(0, 0, 0, 0.2);
  animation: flutuar 6s ease-in-out infinite;
}
.flutuante-0 { top: 3.5rem; left: 0; }
.flutuante-1 { top: 50%; right: -1rem; animation-delay: -2s; }
.flutuante-2 { bottom: 3.5rem; left: 2rem; animation-delay: -4s; }
@keyframes flutuar { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
@keyframes girar { to { transform: rotate(360deg); } }

.cartao-entrar {
  width: 100%; max-width: 27rem; padding: 2rem; border-radius: 1.25rem; color: var(--bs-body-color);
  background: var(--bs-body-bg); box-shadow: 0 24px 60px rgba(0, 0, 0, 0.25);
}
.voltar { text-decoration: none; font-weight: 600; }
.icone-perfil {
  display: inline-flex; align-items: center; justify-content: center; width: 3rem; height: 3rem; border-radius: 0.9rem;
  background: var(--ge-amarelo); color: #16305a; flex: none;
}

.rodape { position: relative; z-index: 1; padding: 1rem 1.5rem; font-size: 0.8125rem; text-align: center; }
.rodape a { color: #c9d5e8; }

/* Janela de escolha do perfil */
.opcoes { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
.opcao {
  display: flex; flex-direction: column; align-items: flex-start; gap: 0.15rem; padding: 1rem; text-align: left;
  border-radius: 1rem; border: 2px solid var(--ge-borda); background: var(--bs-body-bg); color: var(--bs-body-color);
  transition: border-color 0.15s ease, transform 0.15s ease, background-color 0.15s ease;
}
.opcao:hover { border-color: var(--bs-primary-border-subtle); transform: translateY(-2px); }
.opcao.escolhida { border-color: var(--ge-azul); background: var(--bs-primary-bg-subtle); }
.opcao-icone {
  display: inline-flex; align-items: center; justify-content: center; width: 2.6rem; height: 2.6rem; margin-bottom: 0.5rem;
  border-radius: 0.75rem; background: var(--ge-azul); color: #fff;
}
.opcao.escolhida .opcao-icone { background: var(--ge-amarelo); color: #16305a; }
.opcao-nome { font-weight: 700; font-size: 1.05rem; }
.opcao-resumo { font-size: 0.8125rem; color: var(--bs-secondary-color); line-height: 1.3; }

.passos { list-style: none; padding: 0; margin: 0 0 1rem; display: grid; gap: 0.75rem; }
.passos li { display: flex; gap: 0.75rem; align-items: flex-start; }
.numero {
  display: inline-flex; align-items: center; justify-content: center; flex: none; width: 1.75rem; height: 1.75rem; border-radius: 50%;
  background: var(--ge-azul); color: #fff; font-weight: 700; font-size: 0.85rem;
}

.passo-enter-active, .passo-leave-active { transition: opacity 0.2s ease, transform 0.2s ease; }
.passo-enter-from { opacity: 0; transform: translateY(10px); }
.passo-leave-to { opacity: 0; transform: translateY(-6px); }

@media (max-width: 575.98px) {
  .ecra-entrar { padding: 0.5rem; }
  .topo { padding: 1rem; }
  .centro { padding: 1rem; }
  .cartao-entrar { padding: 1.5rem; }
}
@media (prefers-reduced-motion: reduce) {
  .anel-2, .flutuante { animation: none; }
  .passo-enter-active, .passo-leave-active, .opcao { transition: none; }
}
</style>
