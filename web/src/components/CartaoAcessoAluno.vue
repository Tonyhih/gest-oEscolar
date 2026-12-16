<script setup>
import { computed, ref, watch } from 'vue';
import { data as fData } from '@/util/formatar.js';
import { ligacaoActivacaoAluno, ligacaoWhatsApp, mensagemAcessoAluno } from '@/util/acessoPortal.js';
import FolhasAcesso from '@/components/FolhasAcesso.vue';

// Código de activação do aluno acabado de criar: a secretaria (ou o director de turma) imprime a folha
// com o QR ou envia a mensagem. O aluno entra depois com o n.º de processo. O código não volta a ser mostrado.
const props = defineProps({ acesso: { type: Object, required: true } });
defineEmits(['fechar']);

const mensagem = computed(() => mensagemAcessoAluno(props.acesso));
const whatsapp = computed(() => ligacaoWhatsApp('', mensagem.value));

const qr = ref('');
watch(() => props.acesso.codigo, async (codigo) => {
  const { default: QRCode } = await import('qrcode');
  qr.value = await QRCode.toString(ligacaoActivacaoAluno(codigo, props.acesso.aluno.numeroProcesso), { type: 'svg', margin: 0 });
}, { immediate: true });

const copiado = ref(false);
async function copiar() {
  try { await navigator.clipboard.writeText(mensagem.value); copiado.value = true; setTimeout(() => { copiado.value = false; }, 2500); } catch { /* sem permissão */ }
}
const folhas = ref(null);
</script>

<template>
  <div class="cartao-acesso" role="status" data-cartao-aluno>
    <div class="d-flex justify-content-between align-items-start gap-2">
      <div>
        <strong>Código de acesso do aluno: {{ acesso.aluno.nome }}</strong>
        <div class="small text-body-secondary">
          {{ acesso.aluno.contaActiva ? 'Já tem conta: com este código escolhe uma palavra-passe nova.' : 'O aluno activa a conta e escolhe a sua palavra-passe.' }}
        </div>
      </div>
      <button type="button" class="btn-close" aria-label="Fechar" @click="$emit('fechar')"></button>
    </div>
    <div class="corpo">
      <div class="flex-grow-1">
        <div class="small text-body-secondary">Código de activação</div>
        <div class="codigo" data-codigo>{{ acesso.codigo }}</div>
        <div class="small">N.º de processo: <strong>{{ acesso.aluno.numeroProcesso }}</strong> · válido até {{ fData(acesso.expiraEm) }}</div>
        <div class="d-flex flex-wrap gap-2 mt-3">
          <button type="button" class="btn btn-primary btn-sm" @click="folhas.imprimir([acesso])">Imprimir folha com QR</button>
          <a class="btn btn-outline-success btn-sm" :href="whatsapp" target="_blank" rel="noopener">Enviar por WhatsApp</a>
          <button type="button" class="btn btn-outline-secondary btn-sm" @click="copiar">{{ copiado ? 'Copiado' : 'Copiar mensagem' }}</button>
        </div>
        <p class="small text-body-secondary mt-2 mb-0">Este código não volta a aparecer. Se se perder, gere outro.</p>
      </div>
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div v-if="qr" class="qr" title="O aluno pode apontar a câmara a este código" v-html="qr"></div>
    </div>
    <FolhasAcesso ref="folhas" />
  </div>
</template>

<style scoped>
.cartao-acesso { padding: 1rem 1.1rem; border-radius: 0.9rem; border: 1px solid #c9d8f0; background: #f2f7fd; }
.corpo { display: flex; gap: 1.25rem; align-items: center; margin-top: 0.75rem; }
.codigo { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 1.75rem; font-weight: 700; letter-spacing: 0.12em; color: var(--ge-azul); }
.qr { width: 120px; flex: none; padding: 8px; background: #fff; border-radius: 10px; border: 1px solid var(--ge-borda); }
.qr :deep(svg) { width: 100%; height: auto; display: block; }
@media (max-width: 575.98px) { .qr { display: none; } }
</style>
