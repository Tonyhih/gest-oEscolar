<script setup>
import { ref } from 'vue';
import { pedidosAcesso } from '@/api/recursos/acessos.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { data as fData } from '@/util/formatar.js';
import { telefoneLegivel } from '@/util/acessoPortal.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import CartaoAcesso from '@/components/CartaoAcesso.vue';

// Pedidos de acesso feitos pelos encarregados na página «Pedir acesso».
// Aprovar só é possível quando o número do pedido está na ficha do aluno: a conta desse encarregado fica activa.
const pedidos = usePedido(() => pedidosAcesso.listar(), { inicial: [] });
const accao = useAccao();
const cartao = ref(null);

async function resolver(p, aprovar) {
  if (!aprovar && !confirm(`Recusar o pedido de ${p.nome}?`)) return;
  const r = await accao.correr(() => pedidosAcesso.responder(p.id, { aprovar }), aprovar ? '' : 'Pedido recusado.');
  if (!r) return;
  cartao.value = r.acesso;
  pedidos.executar();
}
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 my-2">
    <div>
      <h1 class="h4 mb-0">Pedidos de acesso ao portal</h1>
      <p class="text-body-secondary small mb-0">Encarregados que pediram o acesso. Confira o número com a ficha do aluno antes de aprovar.</p>
    </div>
    <RouterLink class="btn btn-outline-primary btn-sm" :to="{ name: 'alunos' }">Alunos</RouterLink>
  </div>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <CartaoAcesso v-if="cartao" :acesso="cartao" class="mb-3" @fechar="cartao = null" />

  <EstadoPedido :carregando="pedidos.carregando.value" :erro="pedidos.erro.value" :vazio="!pedidos.dados.value.length"
                texto-vazio="Não há pedidos por resolver." @repetir="pedidos.executar()">
    <div class="vstack gap-2">
      <article v-for="p in pedidos.dados.value" :key="p.id" class="card shadow-sm" data-pedido-acesso>
        <div class="card-body d-flex flex-wrap justify-content-between gap-3">
          <div>
            <strong>{{ p.nome }}</strong> <span class="small text-body-secondary">· {{ telefoneLegivel(p.telefone) }}</span>
            <div class="small">
              Para <RouterLink :to="{ name: 'aluno', params: { id: p.alunoId } }">{{ p.aluno }}</RouterLink>
              <span class="text-body-secondary"> · processo {{ p.numeroProcesso }}{{ p.turma ? ` · ${p.turma}` : '' }} · pedido a {{ fData(p.criadoEm) }}</span>
            </div>
            <div class="small mt-1">
              <span v-if="p.encarregado" class="text-success">
                ✓ O número é de {{ p.encarregado.nome }} ({{ p.encarregado.parentesco }}) na ficha do aluno.
                <template v-if="p.encarregado.acessoPortal"> Já tem conta: aprovar gera uma palavra-passe nova (a anterior deixa de servir).</template>
              </span>
              <span v-else class="text-danger">
                ✗ Este número não está na ficha do aluno. Confirme com a família e acrescente-o na ficha antes de aprovar.
              </span>
            </div>
          </div>
          <div class="d-flex gap-2 align-items-start">
            <button type="button" class="btn btn-sm btn-primary" :disabled="accao.ocupado.value || !p.encarregado" @click="resolver(p, true)">Aprovar</button>
            <button type="button" class="btn btn-sm btn-outline-danger" :disabled="accao.ocupado.value" @click="resolver(p, false)">Recusar</button>
          </div>
        </div>
      </article>
    </div>
  </EstadoPedido>
</template>
