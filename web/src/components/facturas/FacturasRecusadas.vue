<script setup>
import { reactive, watch } from 'vue';
import { facturacao as recursoFacturacao } from '@/api/recursos/facturacao.js';
import { useAccao } from '@/composables/usePedido.js';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { data as fData, kz } from '@/util/formatar.js';

// As facturas que o encarregado recusou no portal da AGT, uma de cada vez e em três passos: saber porquê, e depois corrigi-la
// ou mantê-la com a prova do serviço. O motivo pode gravar-se sozinho; ela só sai daqui com a decisão.
const props = defineProps({ recusadas: { type: Array, required: true } });
const emit = defineEmits(['mudou', 'aluno']);
const accao = useAccao();
/** O que o director está a escrever, por factura; o que já gravou vem da API. */
const respostas = reactive({});
watch(() => props.recusadas, (lista) => {
  for (const d of lista) if (!respostas[d.id]) respostas[d.id] = { motivo: d.recusaMotivo ?? '', prova: '' };
}, { immediate: true });
const resposta = (d) => respostas[d.id];
const temMotivo = (d) => resposta(d).motivo.trim().length >= 3;

async function gravar(d, decisao) {
  const { motivo, prova } = resposta(d);
  const corpo = { motivo: motivo.trim(), ...(decisao ? { decisao } : {}), ...(decisao === 'certa' ? { prova: prova.trim() } : {}) };
  const r = await accao.correr(() => recursoFacturacao.tratarRecusa(d.id, corpo, undefined, { fila: false }));
  if (!r) return;
  accao.sucesso.value = { certa: `A ${d.numero} mantém-se, com a prova guardada.`, errada: `A recusa da ${d.numero} ficou tratada.` }[decisao] ?? 'Motivo gravado.';
  emit('mudou');
}
</script>

<template>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <section v-if="recusadas.length" class="card border-danger shadow-sm mb-3" aria-labelledby="t-recusas" data-recusas>
    <div class="card-header"><h2 id="t-recusas" class="h6 mb-0">Facturas que o encarregado recusou na AGT ({{ recusadas.length }})</h2></div>
    <ul class="list-group list-group-flush small">
      <li v-for="d in recusadas" :key="d.id" class="list-group-item" :data-recusa="d.numero">
        <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
          <span><strong>{{ d.numero }}</strong><template v-if="d.alunoNome"> · {{ d.alunoNome }}</template><template v-if="d.total !== null"> · {{ kz(d.total) }}</template> · {{ fData(d.dia) }}</span>
          <button v-if="d.alunoId" type="button" class="btn btn-sm btn-outline-secondary" @click="emit('aluno', d.alunoId)">Ver o aluno</button>
        </div>
        <ol class="ps-3 mb-0">
          <li class="mb-3">
            <label :for="`rc-motivo-${d.id}`" class="form-label mb-1"><strong>Pergunte ao encarregado porque a recusou</strong> e escreva a resposta.</label>
            <textarea :id="`rc-motivo-${d.id}`" v-model="resposta(d).motivo" class="form-control form-control-sm" rows="2" maxlength="500"></textarea>
            <button type="button" class="btn btn-sm btn-outline-primary mt-1" :disabled="!temMotivo(d) || accao.ocupado.value || resposta(d).motivo.trim() === d.recusaMotivo" data-gravar-motivo @click="gravar(d)">Gravar o motivo</button>
          </li>
          <li class="mb-3">
            <strong>Se a factura está errada,</strong> anule o pagamento ou devolva a parte errada na ficha do aluno: sai a nota de crédito. Depois registe o pagamento certo, que leva a factura nova.
            <button type="button" class="btn btn-sm btn-outline-primary d-block mt-1" :disabled="!d.comNota || !temMotivo(d) || accao.ocupado.value" data-errada @click="gravar(d, 'errada')">Já está corrigida</button>
            <span v-if="!d.comNota" class="text-body-secondary">Este botão abre-se quando houver uma nota de crédito desta factura.</span>
          </li>
          <li>
            <strong>Se está certa,</strong> mantenha-a e diga que prova tem do serviço e onde a guarda.
            <input v-model="resposta(d).prova" class="form-control form-control-sm mt-1" maxlength="500" :aria-label="`Prova do serviço da ${d.numero}`" placeholder="Matrícula, presenças, contrato…" />
            <button type="button" class="btn btn-sm btn-outline-primary mt-1" :disabled="resposta(d).prova.trim().length < 3 || !temMotivo(d) || accao.ocupado.value" data-certa @click="gravar(d, 'certa')">Manter a factura</button>
          </li>
        </ol>
      </li>
    </ul>
  </section>
</template>
