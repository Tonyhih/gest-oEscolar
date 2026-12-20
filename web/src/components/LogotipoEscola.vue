<script setup>
import { ref, watch } from 'vue';
import { api } from '@/api/cliente.js';
import { useAccao } from '@/composables/usePedido.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { FORMATOS_LOGOTIPO, reduzirLogotipo } from '@/util/logotipo.js';

// Ver, enviar, trocar e retirar o logótipo de uma escola. «caminho» é o endereço da API:
// /escola/logotipo (a própria escola) ou /plataforma/escolas/:id/logotipo (administrador da plataforma).
const props = defineProps({
  caminho: { type: String, required: true },
  nomeEscola: { type: String, default: '' },
  id: { type: String, default: 'logotipo' },
});
const emit = defineEmits(['mudou']);
const imagem = ref(null);
const carregado = ref(false);
const accao = useAccao();
const ficheiro = ref(null);

async function carregar() {
  carregado.value = false;
  try { imagem.value = (await api.get(props.caminho))?.imagem ?? null; } catch { imagem.value = null; }
  carregado.value = true;
}
watch(() => props.caminho, carregar, { immediate: true });

async function enviar(evento) {
  const f = evento.target.files?.[0];
  if (!f) return;
  const r = await accao.correr(async () => {
    const nova = await reduzirLogotipo(f);
    await api.put(props.caminho, { imagem: nova }, undefined, { fila: false });
    return nova;
  }, 'Logótipo gravado.');
  if (ficheiro.value) ficheiro.value.value = '';
  if (r) { imagem.value = r; emit('mudou', r); }
}

async function retirar() {
  if (!confirm('Retirar o logótipo da escola?')) return;
  const r = await accao.correr(() => api.delete(props.caminho), 'Logótipo retirado.');
  if (r) { imagem.value = null; emit('mudou', null); }
}
</script>

<template>
  <div>
    <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
    <div class="d-flex flex-wrap align-items-center gap-3">
      <div class="logotipo-caixa" aria-live="polite">
        <img v-if="imagem" :src="imagem" :alt="`Logótipo ${nomeEscola ? `de ${nomeEscola}` : 'da escola'}`" />
        <span v-else class="small text-body-secondary text-center">{{ carregado ? 'Sem logótipo' : 'A carregar…' }}</span>
      </div>
      <div class="d-flex flex-column gap-2">
        <label class="btn btn-outline-primary btn-sm mb-0" :for="`${id}-ficheiro`" :class="{ disabled: accao.ocupado.value }">
          {{ imagem ? 'Trocar logótipo' : 'Enviar logótipo' }}
        </label>
        <input :id="`${id}-ficheiro`" ref="ficheiro" type="file" class="visually-hidden" :accept="FORMATOS_LOGOTIPO"
               :disabled="accao.ocupado.value" @change="enviar" />
        <button v-if="imagem" type="button" class="btn btn-outline-danger btn-sm" :disabled="accao.ocupado.value" @click="retirar">Retirar</button>
      </div>
    </div>
    <div class="form-text">PNG, JPEG ou WebP. A imagem é reduzida antes de enviar (lado maior de 320 px). Um fundo transparente fica bem no cabeçalho.</div>
  </div>
</template>

<style scoped>
.logotipo-caixa {
  width: 96px; height: 96px; flex: none; border: 1px solid var(--bs-border-color); border-radius: 12px;
  display: flex; align-items: center; justify-content: center; background: #fff; padding: 6px; overflow: hidden;
}
.logotipo-caixa img { max-width: 100%; max-height: 100%; object-fit: contain; }
</style>
