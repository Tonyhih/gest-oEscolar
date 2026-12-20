<script setup>
import { computed, ref, watch } from 'vue';
import { PROVINCIAS, municipiosDe, provinciaOficial } from '@/util/angola.js';

// Província e município de Angola escolhidos da lista oficial (Lei n.º 14/24): o município depende da
// província. Um valor antigo que não está na lista continua a aparecer (marcado), para não se perder ao gravar
// outra coisa. Com «permitirOutro» (naturalidade do aluno), há a opção «Fora de Angola» para escrever à mão.
const provincia = defineModel('provincia', { type: String, default: '' });
const municipio = defineModel('municipio', { type: String, default: '' });
const props = defineProps({
  id: { type: String, default: 'local' },
  obrigatorio: { type: Boolean, default: false },
  permitirOutro: { type: Boolean, default: false },
  rotuloProvincia: { type: String, default: 'Província' },
  rotuloMunicipio: { type: String, default: 'Município' },
  coluna: { type: String, default: 'col-md-6' },
});

const OUTRO = '__fora__';
const dentro = (p) => PROVINCIAS.includes(p);
// Fora de Angola: só quando há uma província escrita que não é das 21 (e não é só outra grafia de uma delas)
const fora = ref(false);
watch(provincia, (p) => {
  if (props.permitirOutro && p && !dentro(p) && !provinciaOficial(p)) fora.value = true;
}, { immediate: true });

const escolhaProvincia = computed({
  get: () => (fora.value ? OUTRO : provincia.value ?? ''),
  set: (v) => {
    if (v === OUTRO) {
      fora.value = true;
      if (dentro(provincia.value)) { provincia.value = ''; municipio.value = ''; }
      return;
    }
    fora.value = false;
    provincia.value = v;
    if (!municipiosDe(v).includes(municipio.value)) municipio.value = '';
  },
});
const provinciaAntiga = computed(() => (!fora.value && provincia.value && !dentro(provincia.value) ? provincia.value : ''));
const municipios = computed(() => municipiosDe(provincia.value));
const municipioAntigo = computed(() => (!fora.value && municipio.value && !municipios.value.includes(municipio.value) ? municipio.value : ''));
</script>

<template>
  <div :class="coluna">
    <label class="form-label" :for="`${id}-provincia`">{{ rotuloProvincia }}</label>
    <select :id="`${id}-provincia`" v-model="escolhaProvincia" class="form-select" :required="obrigatorio">
      <option value="" :disabled="obrigatorio">{{ obrigatorio ? 'Escolha a província…' : '—' }}</option>
      <option v-if="provinciaAntiga" :value="provinciaAntiga">{{ provinciaAntiga }} (fora da lista: escolha outra)</option>
      <option v-for="p in PROVINCIAS" :key="p" :value="p">{{ p }}</option>
      <option v-if="permitirOutro" :value="OUTRO">Fora de Angola (escrever)</option>
    </select>
    <input v-if="fora" :id="`${id}-provincia-fora`" v-model="provincia" class="form-control mt-1"
           :aria-label="`${rotuloProvincia} (fora de Angola)`" placeholder="País ou região" />
  </div>
  <div :class="coluna">
    <label class="form-label" :for="`${id}-municipio`">{{ rotuloMunicipio }}</label>
    <input v-if="fora" :id="`${id}-municipio`" v-model="municipio" class="form-control" placeholder="Cidade ou localidade" />
    <select v-else :id="`${id}-municipio`" v-model="municipio" class="form-select" :required="obrigatorio" :disabled="!municipios.length && !municipioAntigo">
      <option value="" :disabled="obrigatorio">{{ municipios.length ? (obrigatorio ? 'Escolha o município…' : '—') : 'Escolha primeiro a província' }}</option>
      <option v-if="municipioAntigo" :value="municipioAntigo">{{ municipioAntigo }} (fora da lista: escolha outro)</option>
      <option v-for="m in municipios" :key="m" :value="m">{{ m }}</option>
    </select>
  </div>
</template>
