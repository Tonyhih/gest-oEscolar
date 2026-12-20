<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAutenticacao, NOMES_PERFIL } from '@/stores/autenticacao.js';
import IconeMenu from '@/components/IconeMenu.vue';
import {
  MENSAGEM_PIN, MINUTOS_SEM_USO, PIN_TAMANHO, PIN_VALIDO, TENTATIVAS, definirPin, digitalDisponivel, ligarDigital, tamanhoPin,
  temDigital, tentativasRestantes, verificarDigital, verificarPin,
} from '@/util/bloqueio.js';

// Ecrã por cima de toda a aplicação (a aplicação por baixo fica inactiva):
//  - 'criar': logo depois de entrar, define o PIN deste aparelho (e, se houver, a digital ou o rosto);
//  - 'desbloquear': depois de 5 minutos sem uso ou ao abrir, pede o PIN ou a digital.
const props = defineProps({ modo: { type: String, required: true } });

const auth = useAutenticacao();
const router = useRouter();
const nome = computed(() => auth.utilizador?.nome ?? '');
const iniciais = computed(() => nome.value.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase());

const pin = ref('');
const confirmacao = ref('');
const erro = ref('');
const ocupado = ref(false);
const passo = ref('pin'); // criar: 'pin' → 'digital' (se o aparelho tiver)
const campo = ref(null);
const comDigital = ref(temDigital(auth.uid));
const podeDigital = ref(false);
const restantes = ref(tentativasRestantes(auth.uid));

// Para desbloquear, o tamanho do PIN guardado (8 nos escolhidos a 20 dez 2026); para criar, sempre PIN_TAMANHO (6)
const tamanho = computed(() => (props.modo === 'desbloquear' ? tamanhoPin(auth.uid) : PIN_TAMANHO));
const soAlgarismos = (v) => v.replace(/\D/g, '').slice(0, tamanho.value);
watch(pin, (v) => { if (v !== soAlgarismos(v)) pin.value = soAlgarismos(v); });
watch(confirmacao, (v) => { if (v !== soAlgarismos(v)) confirmacao.value = soAlgarismos(v); });

async function focar() {
  await nextTick();
  campo.value?.focus();
}

onMounted(async () => {
  document.documentElement.classList.add('menu-aberto'); // a página por baixo não desliza
  podeDigital.value = await digitalDisponivel();
  focar();
});
onBeforeUnmount(() => document.documentElement.classList.remove('menu-aberto'));

// ------------------------------------------------------------------------------------------- Criar o PIN
async function guardarPin() {
  erro.value = '';
  if (!PIN_VALIDO.test(pin.value)) { erro.value = MENSAGEM_PIN; return; }
  if (pin.value !== confirmacao.value) { erro.value = 'Os dois PIN não são iguais.'; confirmacao.value = ''; return; }
  ocupado.value = true;
  try {
    await definirPin(auth.uid, pin.value);
    if (podeDigital.value) passo.value = 'digital';
    else auth.pinDefinido();
  } catch (e) {
    erro.value = e.message;
  } finally {
    ocupado.value = false;
    pin.value = '';
    confirmacao.value = '';
  }
}

async function activarDigital() {
  erro.value = '';
  ocupado.value = true;
  try {
    await ligarDigital(auth.uid, nome.value);
    auth.pinDefinido();
  } catch {
    erro.value = 'Não foi possível ligar a digital ou o rosto. Pode ligá-la mais tarde no seu perfil.';
  } finally {
    ocupado.value = false;
  }
}

// ------------------------------------------------------------------------------------------- Desbloquear
async function desbloquearComPin() {
  if (ocupado.value || pin.value.length !== tamanho.value) return;
  erro.value = '';
  ocupado.value = true;
  try {
    const r = await verificarPin(auth.uid, pin.value);
    restantes.value = r.restantes;
    if (r.ok) { auth.desbloquear(); return; }
    if (r.restantes === 0) { terminar('tentativas'); return; }
    erro.value = `PIN errado. ${r.restantes === 1 ? 'Resta 1 tentativa' : `Restam ${r.restantes} tentativas`}; depois a sessão termina.`;
  } finally {
    ocupado.value = false;
    pin.value = '';
    focar();
  }
}
// Com todos os algarismos escritos, verifica logo (sem ter de carregar no botão)
watch(pin, (v) => { if (props.modo === 'desbloquear' && v.length === tamanho.value) desbloquearComPin(); });

async function desbloquearComDigital() {
  erro.value = '';
  try {
    if (await verificarDigital(auth.uid)) auth.desbloquear();
    else erro.value = 'A digital ou o rosto não foi confirmado. Use o PIN.';
  } catch {
    erro.value = 'A digital ou o rosto não foi confirmado. Use o PIN.';
  }
}

/** PIN esquecido ou tentativas esgotadas: a sessão termina e entra-se com a palavra-passe. */
function terminar(motivo) {
  auth.terminarNoAparelho();
  router.push({ name: 'entrar', query: { passo: 'formulario', bloqueio: motivo } });
}

function sair() {
  auth.terminarNoAparelho();
  router.push({ name: 'entrar', query: { passo: 'formulario' } });
}
</script>

<template>
  <div class="ecra-bloqueio" role="dialog" aria-modal="true" :aria-labelledby="`bloqueio-titulo`">
    <div class="cartao-bloqueio">
      <div class="text-center mb-4">
        <span class="avatar-grande mb-3" aria-hidden="true">{{ iniciais }}</span>
        <p class="small text-body-secondary mb-1">{{ nome }} · {{ NOMES_PERFIL[auth.perfil] }}</p>

        <template v-if="modo === 'criar' && passo === 'pin' && auth.pinAntigo">
          <h1 id="bloqueio-titulo" class="h4 mb-2">Escolha um PIN novo</h1>
          <p class="text-body-secondary small mb-0" data-pin-antigo>
            O PIN passou a ter {{ PIN_TAMANHO }} algarismos. Escolha um novo para continuar a proteger a sua conta neste aparelho.
          </p>
        </template>
        <template v-else-if="modo === 'criar' && passo === 'pin'">
          <h1 id="bloqueio-titulo" class="h4 mb-2">Proteja a sua conta neste aparelho</h1>
          <p class="text-body-secondary small mb-0">
            Escolha um PIN de {{ PIN_TAMANHO }} algarismos. A aplicação pede-o ao abrir e depois de {{ MINUTOS_SEM_USO }} minutos sem uso,
            para ninguém usar a sua conta se pegar no aparelho.
          </p>
        </template>
        <template v-else-if="modo === 'criar'">
          <h1 id="bloqueio-titulo" class="h4 mb-2">Usar a impressão digital ou o rosto?</h1>
          <p class="text-body-secondary small mb-0">Desbloqueia sem escrever o PIN. O PIN continua a servir.</p>
        </template>
        <template v-else>
          <h1 id="bloqueio-titulo" class="h4 mb-2">Aplicação bloqueada</h1>
          <p class="text-body-secondary small mb-0">Introduza o PIN para continuar.</p>
        </template>
      </div>

      <!-- Criar o PIN -->
      <form v-if="modo === 'criar' && passo === 'pin'" novalidate @submit.prevent="guardarPin">
        <label for="pin-novo" class="form-label fw-semibold">PIN ({{ PIN_TAMANHO }} algarismos)</label>
        <input id="pin-novo" ref="campo" v-model="pin" class="form-control form-control-lg campo-pin mb-3" type="password"
               inputmode="numeric" autocomplete="off" :maxlength="PIN_TAMANHO" pattern="[0-9]*" required>
        <label for="pin-confirmar" class="form-label fw-semibold">Repita o PIN</label>
        <input id="pin-confirmar" v-model="confirmacao" class="form-control form-control-lg campo-pin mb-3" type="password"
               inputmode="numeric" autocomplete="off" :maxlength="PIN_TAMANHO" pattern="[0-9]*" required>
        <div v-if="erro" class="alert alert-danger py-2 small" role="alert">{{ erro }}</div>
        <button class="btn btn-primary btn-lg w-100" type="submit" :disabled="ocupado">Guardar o PIN</button>
        <p class="small text-body-secondary mt-3 mb-0">
          Evite a data de nascimento e algarismos iguais ou seguidos. Se esquecer o PIN, entra de novo com a palavra-passe.
        </p>
        <button type="button" class="btn btn-link btn-sm w-100 mt-2" @click="sair">Sair</button>
      </form>

      <!-- Ligar a digital -->
      <div v-else-if="modo === 'criar'">
        <div v-if="erro" class="alert alert-warning py-2 small" role="alert">{{ erro }}</div>
        <button class="btn btn-primary btn-lg w-100 d-inline-flex align-items-center justify-content-center gap-2 mb-2"
                type="button" :disabled="ocupado" @click="activarDigital">
          <IconeMenu nome="impressao-digital" :tamanho="20" />Usar a digital ou o rosto
        </button>
        <button class="btn btn-outline-secondary w-100" type="button" @click="auth.pinDefinido()">Agora não, só o PIN</button>
      </div>

      <!-- Desbloquear -->
      <form v-else novalidate @submit.prevent="desbloquearComPin">
        <label for="pin" class="visually-hidden">PIN</label>
        <input id="pin" ref="campo" v-model="pin" class="form-control form-control-lg campo-pin mb-3" type="password"
               inputmode="numeric" autocomplete="off" :maxlength="tamanho" pattern="[0-9]*" :placeholder="'•'.repeat(tamanho)"
               :disabled="ocupado" aria-describedby="pin-ajuda">
        <div v-if="erro" class="alert alert-danger py-2 small" role="alert">{{ erro }}</div>
        <p v-else id="pin-ajuda" class="small text-body-secondary text-center">
          {{ restantes < TENTATIVAS ? `Restam ${restantes} tentativas.` : `Ao fim de ${TENTATIVAS} PIN errados a sessão termina.` }}
        </p>
        <button v-if="comDigital" class="btn btn-primary btn-lg w-100 d-inline-flex align-items-center justify-content-center gap-2 mb-2"
                type="button" @click="desbloquearComDigital">
          <IconeMenu nome="impressao-digital" :tamanho="20" />Usar a digital ou o rosto
        </button>
        <button class="btn btn-link btn-sm w-100" type="button" @click="terminar('esquecido')">
          Esqueci-me do PIN: entrar com a palavra-passe
        </button>
      </form>
    </div>
  </div>
</template>

<style scoped>
.ecra-bloqueio {
  position: fixed; inset: 0; z-index: 2000; overflow-y: auto;
  display: flex; align-items: center; justify-content: center; padding: 1.25rem;
  /* Opaco: nada da página por baixo fica visível */
  background: linear-gradient(160deg, var(--ge-azul) 0%, var(--ge-azul-profundo) 100%);
}
.cartao-bloqueio {
  width: 100%; max-width: 24rem; background: var(--bs-body-bg); border-radius: 1.25rem; padding: 1.75rem 1.5rem;
  box-shadow: 0 1.5rem 3rem rgba(0, 0, 0, 0.25);
}
.campo-pin { text-align: center; letter-spacing: 0.6em; font-size: 1.5rem; font-variant-numeric: tabular-nums; }
</style>
