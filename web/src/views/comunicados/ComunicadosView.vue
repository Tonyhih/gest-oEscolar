<script setup>
import { computed } from 'vue';
import { comunicados as recurso } from '@/api/recursos/comunicados.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { classes as recursoClasses } from '@/api/recursos/estrutura.js';
import { useAccao, usePedido } from '@/composables/usePedido.js';
import { dataHora } from '@/util/formatar.js';
import { ESTADOS_COMUNICADO, descreverDestinos } from '@/util/comunicados.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

// Comunicados livres da direcção: a lista de tudo o que se escreveu, com o estado e os recibos de leitura.
// Daqui escreve-se um novo, publica-se, arquiva-se e abre-se a página de cada um.
const accao = useAccao();
const lista = usePedido(() => recurso.listar());
const listaTurmas = usePedido(() => recursoTurmas.listar(), { inicial: [] });
const listaClasses = usePedido(() => recursoClasses.listar(), { inicial: [] });

const nomes = computed(() => ({
  turmas: Object.fromEntries((listaTurmas.dados.value ?? []).map((t) => [t.id, t.designacao])),
  niveis: Object.fromEntries((listaClasses.dados.value ?? []).map((c) => [c.id, c.designacao])),
}));

async function publicar(c) {
  if (await accao.correr(() => recurso.publicar(c.id), 'Comunicado publicado.')) lista.executar();
}
async function arquivar(c) {
  if (!confirm(`Arquivar «${c.titulo}»? Deixa de aparecer no portal.`)) return;
  if (await accao.correr(() => recurso.arquivar(c.id), 'Comunicado arquivado.')) lista.executar();
}
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-3">
    <div>
      <h1 class="h4 mb-1">Comunicados</h1>
      <p class="text-body-secondary mb-0">Mensagens da direcção para as famílias e a equipa, com recibo de leitura.</p>
    </div>
    <RouterLink class="btn btn-primary" :to="{ name: 'comunicado-novo' }">Novo comunicado</RouterLink>
  </div>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

  <EstadoPedido :carregando="lista.carregando.value && !lista.dados.value" :erro="lista.erro.value"
                :vazio="Boolean(lista.dados.value && lista.dados.value.length === 0)"
                texto-vazio="Ainda não há comunicados. Escreva o primeiro em «Novo comunicado»."
                @repetir="lista.executar()">
    <div class="table-responsive">
      <table class="table align-middle">
        <thead>
          <tr>
            <th scope="col">Título</th>
            <th scope="col">Destino</th>
            <th scope="col">Estado</th>
            <th scope="col" class="text-end">Lidos</th>
            <th scope="col">Data</th>
            <th scope="col"><span class="visually-hidden">Acções</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in lista.dados.value ?? []" :key="c.id">
            <td>
              <RouterLink :to="{ name: 'comunicado', params: { id: c.id } }" class="fw-bold text-decoration-none">{{ c.titulo }}</RouterLink>
              <span v-if="c.fixado" class="badge text-bg-primary ms-1">Fixado</span>
            </td>
            <td class="small">{{ descreverDestinos(c.destinos, nomes) }}</td>
            <td><span class="badge" :class="ESTADOS_COMUNICADO[c.estado].classe">{{ ESTADOS_COMUNICADO[c.estado].texto }}</span></td>
            <td class="text-end">{{ c.lidos }}<span v-if="c.requerConfirmacao" class="text-body-secondary"> · {{ c.confirmados }} conf.</span></td>
            <td class="small text-body-secondary">{{ dataHora(c.publicadoEm ?? c.criadoEm) }}</td>
            <td class="text-end">
              <button v-if="c.estado === 'rascunho'" type="button" class="btn btn-sm btn-success me-1" :disabled="accao.ocupado.value" @click="publicar(c)">Publicar</button>
              <button v-if="c.estado !== 'arquivado'" type="button" class="btn btn-sm btn-outline-secondary" :disabled="accao.ocupado.value" @click="arquivar(c)">Arquivar</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </EstadoPedido>
</template>
