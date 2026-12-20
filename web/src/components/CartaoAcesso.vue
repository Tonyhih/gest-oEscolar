<script setup>
import { computed, ref, watch } from 'vue';
import { ligacaoEntrada, ligacaoWhatsApp, mensagemAcesso, telefoneLegivel } from '@/util/acessoPortal.js';
import FolhasAcesso from '@/components/FolhasAcesso.vue';
import { imagemQr } from '@/util/qr.js';

// Credenciais acabadas de criar: a conta do encarregado já está activa. O utilizador é o telemóvel e a
// palavra-passe provisória é o código; a secretaria envia-os por WhatsApp ou imprime a folha com o QR.
// O código não volta a ser mostrado (na base de dados só fica o hash).
const props = defineProps({ acesso: { type: Object, required: true } });
defineEmits(['fechar']);

const nomes = computed(() => props.acesso.alunos.map((a) => a.nome).join(', '));
const mensagem = computed(() => (props.acesso.codigo ? mensagemAcesso(props.acesso) : ''));
const whatsapp = computed(() => ligacaoWhatsApp(props.acesso.encarregado.telefoneNormalizado, mensagem.value));

const qr = ref('');
watch(() => props.acesso.codigo, async (codigo) => {
  if (!codigo) { qr.value = ''; return; }
  qr.value = await imagemQr(ligacaoEntrada('encarregado', telefoneLegivel(props.acesso.encarregado.telefoneNormalizado)));
}, { immediate: true });

const copiado = ref(false);
async function copiar() {
  try { await navigator.clipboard.writeText(mensagem.value); copiado.value = true; setTimeout(() => { copiado.value = false; }, 2500); } catch { /* sem permissão */ }
}
const folhas = ref(null);
</script>

<template>
  <div class="cartao-acesso" role="status">
    <!-- Encarregado sem telemóvel: utilizador e palavra-passe gerados (mostrados uma só vez) -->
    <template v-if="acesso.tipo === 'utilizador'">
      <div class="d-flex justify-content-between align-items-start gap-2">
        <div>
          <strong>{{ acesso.nova ? 'Palavra-passe nova' : 'Utilizador criado' }} para {{ acesso.encarregado.nome }}</strong>
          <div class="small text-body-secondary">Para acompanhar {{ nomes }}. Entra com a opção «Encarregado».</div>
        </div>
        <button type="button" class="btn-close" aria-label="Fechar" @click="$emit('fechar')"></button>
      </div>
      <dl class="credenciais mt-2 mb-2" data-utilizador-encarregado>
        <dt class="small text-body-secondary">Utilizador</dt><dd class="codigo">{{ acesso.utilizador }}</dd>
        <dt class="small text-body-secondary">Palavra-passe</dt><dd class="codigo">{{ acesso.palavraPasse }}</dd>
      </dl>
      <button type="button" class="btn btn-primary btn-sm" @click="folhas.imprimir([acesso])">Imprimir folha</button>
      <p class="small text-body-secondary mt-2 mb-0">No primeiro acesso, o encarregado escolhe uma palavra-passe só sua. Esta não volta a aparecer.</p>
      <FolhasAcesso ref="folhas" />
    </template>
    <template v-else-if="acesso.codigo">
      <div class="d-flex justify-content-between align-items-start gap-2">
        <div>
          <strong>Conta do portal activa para {{ acesso.encarregado.nome }}</strong>
          <div class="small text-body-secondary">Para acompanhar {{ nomes }}. Entra com a opção «Encarregado».</div>
        </div>
        <button type="button" class="btn-close" aria-label="Fechar" @click="$emit('fechar')"></button>
      </div>
      <div class="corpo">
        <div class="flex-grow-1">
          <div class="small">Utilizador (telemóvel): <strong>{{ telefoneLegivel(acesso.encarregado.telefoneNormalizado) }}</strong></div>
          <div class="small text-body-secondary mt-1">Palavra-passe provisória</div>
          <div class="codigo" data-codigo>{{ acesso.codigo }}</div>
          <div class="d-flex flex-wrap gap-2 mt-3">
            <a class="btn btn-success btn-sm" :href="whatsapp" target="_blank" rel="noopener">Enviar por WhatsApp</a>
            <button type="button" class="btn btn-outline-primary btn-sm" @click="folhas.imprimir([acesso])">Imprimir folha com QR</button>
            <button type="button" class="btn btn-outline-secondary btn-sm" @click="copiar">{{ copiado ? 'Copiado' : 'Copiar mensagem' }}</button>
          </div>
          <p class="small text-body-secondary mt-2 mb-0">No primeiro acesso, o encarregado escolhe uma palavra-passe só sua. Esta não volta a aparecer: se se perder, gere outra.</p>
        </div>
                <div v-if="qr" class="qr" title="O encarregado pode apontar a câmara a este código"><img :src="qr" alt="Código QR para abrir a entrada do encarregado"></div>
      </div>
      <FolhasAcesso ref="folhas" />
    </template>
    <template v-else-if="acesso.aviso">
      <div class="d-flex justify-content-between align-items-start gap-2">
        <span><strong>Sem acesso ao portal para {{ acesso.encarregado.nome }}.</strong> {{ acesso.aviso }}</span>
        <button type="button" class="btn-close" aria-label="Fechar" @click="$emit('fechar')"></button>
      </div>
    </template>
    <template v-else>
      <div class="d-flex justify-content-between align-items-start gap-2">
        <span><strong>{{ acesso.encarregado.nome }}</strong> já tem conta no portal e passa a ver também {{ nomes }}.</span>
        <button type="button" class="btn-close" aria-label="Fechar" @click="$emit('fechar')"></button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.cartao-acesso {
  padding: 1rem 1.1rem; border-radius: 0.9rem; border: 1px solid #bfe3cf; background: #effaf3;
}
.corpo { display: flex; gap: 1.25rem; align-items: center; margin-top: 0.75rem; }
.codigo { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 1.75rem; font-weight: 700; letter-spacing: 0.12em; color: var(--bs-primary); }
.credenciais dd { margin-bottom: 0.4rem; font-size: 1.35rem; }
.qr { width: 120px; flex: none; padding: 8px; background: #fff; border-radius: 10px; border: 1px solid var(--ge-borda); }
.qr img { width: 100%; height: auto; display: block; }
@media (max-width: 575.98px) { .qr { display: none; } }
</style>
