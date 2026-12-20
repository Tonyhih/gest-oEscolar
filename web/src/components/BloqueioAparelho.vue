<script setup>
import { onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAutenticacao } from '@/stores/autenticacao.js';
import IconeMenu from '@/components/IconeMenu.vue';
import {
  MENSAGEM_PIN, MINUTOS_SEM_USO, PIN_TAMANHO, PIN_VALIDO, definirPin, desligarDigital, digitalDisponivel, ligarDigital, tamanhoPin, temDigital, verificarPin,
} from '@/util/bloqueio.js';

// Bloqueio deste aparelho: mudar o PIN e ligar ou desligar a digital/rosto (perfil e portal)
const auth = useAutenticacao();
const router = useRouter();
const podeDigital = ref(false);
const comDigital = ref(temDigital(auth.uid));
const mudar = ref(false);
const actual = ref('');
const novo = ref('');
const repetir = ref('');
const erro = ref('');
const feito = ref('');
const ocupado = ref(false);

onMounted(async () => { podeDigital.value = await digitalDisponivel(); });
// O PIN actual tem o tamanho do que está guardado (pode ser um de 8); o novo tem sempre PIN_TAMANHO (6)
const tamanhoActual = tamanhoPin(auth.uid);
watch(actual, (v) => { const d = v.replace(/\D/g, '').slice(0, tamanhoActual); if (d !== v) actual.value = d; });
for (const campo of [novo, repetir]) watch(campo, (v) => { const d = v.replace(/\D/g, '').slice(0, PIN_TAMANHO); if (d !== v) campo.value = d; });

async function guardar() {
  erro.value = '';
  feito.value = '';
  if (!PIN_VALIDO.test(novo.value)) { erro.value = MENSAGEM_PIN; return; }
  if (novo.value !== repetir.value) { erro.value = 'Os dois PIN novos não são iguais.'; return; }
  ocupado.value = true;
  try {
    // Pede o PIN actual: quem pegar no aparelho desbloqueado não o muda sem o saber
    const r = await verificarPin(auth.uid, actual.value);
    if (!r.ok) {
      if (r.restantes === 0) {
        auth.terminarNoAparelho();
        router.push({ name: 'entrar', query: { passo: 'formulario', bloqueio: 'tentativas' } });
        return;
      }
      erro.value = `O PIN actual está errado (${r.restantes === 1 ? 'resta 1 tentativa' : `restam ${r.restantes} tentativas`}).`;
      return;
    }
    await definirPin(auth.uid, novo.value);
    feito.value = 'PIN alterado.';
    mudar.value = false;
  } catch (e) {
    erro.value = e.message;
  } finally {
    ocupado.value = false;
    actual.value = '';
    novo.value = '';
    repetir.value = '';
  }
}

async function alternarDigital() {
  erro.value = '';
  feito.value = '';
  if (comDigital.value) {
    desligarDigital(auth.uid);
    comDigital.value = false;
    feito.value = 'A digital ou o rosto deixou de desbloquear este aparelho.';
    return;
  }
  try {
    await ligarDigital(auth.uid, auth.utilizador?.nome ?? '');
    comDigital.value = true;
    feito.value = 'A digital ou o rosto passa a desbloquear este aparelho.';
  } catch {
    erro.value = 'Não foi possível ligar a digital ou o rosto.';
  }
}
</script>

<template>
  <section class="card shadow-sm mb-3" aria-labelledby="t-bloqueio">
    <div class="card-header"><h2 id="t-bloqueio" class="h6 mb-0">Bloqueio deste aparelho</h2></div>
    <div class="card-body">
      <p class="small text-body-secondary">
        A aplicação pede o PIN {{ podeDigital ? 'ou a digital ' : '' }}ao abrir e depois de {{ MINUTOS_SEM_USO }} minutos sem uso.
        Ao fim de 5 PIN errados, a sessão termina.
      </p>
      <div v-if="feito" class="alert alert-success py-2 small" role="status">{{ feito }}</div>
      <div v-if="erro" class="alert alert-danger py-2 small" role="alert">{{ erro }}</div>

      <form v-if="mudar" novalidate class="mb-2" @submit.prevent="guardar">
        <label for="pin-actual" class="form-label small fw-semibold">PIN actual</label>
        <input id="pin-actual" v-model="actual" class="form-control mb-2" type="password" inputmode="numeric" autocomplete="off" :maxlength="tamanhoActual">
        <label for="pin-novo-perfil" class="form-label small fw-semibold">PIN novo ({{ PIN_TAMANHO }} algarismos)</label>
        <input id="pin-novo-perfil" v-model="novo" class="form-control mb-2" type="password" inputmode="numeric" autocomplete="off" :maxlength="PIN_TAMANHO">
        <label for="pin-repetir-perfil" class="form-label small fw-semibold">Repita o PIN novo</label>
        <input id="pin-repetir-perfil" v-model="repetir" class="form-control mb-3" type="password" inputmode="numeric" autocomplete="off" :maxlength="PIN_TAMANHO">
        <div class="d-flex gap-2">
          <button class="btn btn-primary" type="submit" :disabled="ocupado">Guardar</button>
          <button class="btn btn-outline-secondary" type="button" @click="mudar = false">Cancelar</button>
        </div>
      </form>
      <div v-else class="d-flex flex-wrap gap-2">
        <button class="btn btn-outline-primary d-inline-flex align-items-center gap-2" type="button" @click="mudar = true; feito = ''">
          <IconeMenu nome="cadeado" :tamanho="16" />Mudar o PIN
        </button>
        <button v-if="podeDigital || comDigital" class="btn btn-outline-primary d-inline-flex align-items-center gap-2" type="button"
                @click="alternarDigital">
          <IconeMenu nome="impressao-digital" :tamanho="16" />{{ comDigital ? 'Desligar a digital ou o rosto' : 'Usar a digital ou o rosto' }}
        </button>
      </div>
    </div>
  </section>
</template>
