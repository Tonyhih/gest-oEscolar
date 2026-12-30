<script setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { comunicados as recurso } from '@/api/recursos/comunicados.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { classes as recursoClasses } from '@/api/recursos/estrutura.js';
import { useAccao, usePedido } from '@/composables/usePedido.js';
import { dataHora } from '@/util/formatar.js';
import { ESTADOS_COMUNICADO, descreverDestinos, ligacaoWhatsAppComunicado } from '@/util/comunicados.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

// A página de um comunicado: o texto, o estado, os destinos e o recibo de leitura (quem leu e quem confirmou).
// Daqui publica-se, arquiva-se, altera-se e envia-se por WhatsApp.
const props = defineProps({ id: { type: String, required: true } });
const router = useRouter();
const accao = useAccao();
const pedido = usePedido(() => recurso.obter(props.id));
const leituras = usePedido(() => recurso.leituras(props.id), { inicial: [] });
const listaTurmas = usePedido(() => recursoTurmas.listar(), { inicial: [] });
const listaClasses = usePedido(() => recursoClasses.listar(), { inicial: [] });

const c = computed(() => pedido.dados.value);
const nomes = computed(() => ({
  turmas: Object.fromEntries((listaTurmas.dados.value ?? []).map((t) => [t.id, t.designacao])),
  niveis: Object.fromEntries((listaClasses.dados.value ?? []).map((x) => [x.id, x.designacao])),
}));
const whatsapp = computed(() => (c.value ? ligacaoWhatsAppComunicado(c.value.titulo, c.value.mensagem) : '#'));

async function publicar() {
  if (await accao.correr(() => recurso.publicar(props.id), 'Comunicado publicado.')) pedido.executar();
}
async function arquivar() {
  if (!confirm('Arquivar este comunicado? Deixa de aparecer no portal.')) return;
  if (await accao.correr(() => recurso.arquivar(props.id), 'Comunicado arquivado.')) pedido.executar();
}
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-3">
    <h1 class="h4 mb-0">Comunicado</h1>
    <RouterLink class="btn btn-link" :to="{ name: 'comunicados' }">← Comunicados</RouterLink>
  </div>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

  <EstadoPedido :carregando="pedido.carregando.value && !c" :erro="pedido.erro.value" @repetir="pedido.executar()">
    <article v-if="c" class="card shadow-sm mb-3">
      <div class="card-body">
        <div class="d-flex flex-wrap justify-content-between align-items-start gap-2">
          <h2 class="h5 mb-1">{{ c.titulo }}
            <span v-if="c.fixado" class="badge text-bg-primary ms-1">Fixado</span>
          </h2>
          <span class="badge" :class="ESTADOS_COMUNICADO[c.estado].classe">{{ ESTADOS_COMUNICADO[c.estado].texto }}</span>
        </div>
        <p class="small text-body-secondary mb-2">
          Por {{ c.autor }} · {{ dataHora(c.publicadoEm ?? c.criadoEm) }} · Destinos: {{ descreverDestinos(c.destinos, nomes) }}
          <span v-if="c.requerConfirmacao"> · pede confirmação</span>
        </p>
        <p style="white-space: pre-line">{{ c.mensagem }}</p>
        <div class="d-flex flex-wrap gap-2">
          <button v-if="c.estado === 'rascunho'" type="button" class="btn btn-success" :disabled="accao.ocupado.value" @click="publicar">Publicar</button>
          <RouterLink v-if="c.estado !== 'arquivado'" class="btn btn-outline-secondary" :to="{ name: 'comunicado-novo', query: { id: c.id } }">Alterar</RouterLink>
          <button v-if="c.estado !== 'arquivado'" type="button" class="btn btn-outline-secondary" :disabled="accao.ocupado.value" @click="arquivar">Arquivar</button>
          <a class="btn btn-outline-success" :href="whatsapp" target="_blank" rel="noopener">Enviar por WhatsApp</a>
        </div>
      </div>
    </article>

    <section v-if="c" class="card shadow-sm" aria-labelledby="t-leituras">
      <div class="card-header">
        <h2 id="t-leituras" class="h6 mb-0">Recibos de leitura ({{ c.lidos }}<span v-if="c.requerConfirmacao"> · {{ c.confirmados }} confirmados</span>)</h2>
      </div>
      <ul class="list-group list-group-flush">
        <li v-for="l in leituras.dados.value ?? []" :key="l.utilizadorId" class="list-group-item d-flex flex-wrap justify-content-between gap-2">
          <span>{{ l.nome }} <span class="small text-body-secondary">({{ l.perfil }})</span></span>
          <span class="small text-body-secondary">
            Lido {{ dataHora(l.lidoEm) }}<span v-if="l.confirmadoEm"> · confirmado {{ dataHora(l.confirmadoEm) }}</span>
          </span>
        </li>
        <li v-if="!(leituras.dados.value ?? []).length" class="list-group-item small text-body-secondary">Ainda ninguém leu este comunicado.</li>
      </ul>
    </section>
  </EstadoPedido>
</template>
