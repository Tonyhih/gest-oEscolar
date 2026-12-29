<script setup>
import { computed } from 'vue';
import { facturacao as recursoFacturacao } from '@/api/recursos/facturacao.js';
import { usePedido } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { textoDoAviso } from '@/util/facturacao.js';

// Pagamentos sem factura há mais de 3 dias, ou a escola desligada na PJ Facturação (RF122). Só se põe na página das
// escolas com a facturação ligada; se não houver nada a dizer, ou a pergunta falhar, não ocupa espaço.
const auth = useAutenticacao();
const aviso = usePedido(() => recursoFacturacao.aviso());
const texto = computed(() => (aviso.dados.value ? textoDoAviso(aviso.dados.value) : null));
</script>

<template>
  <div v-if="texto" class="alert alert-warning d-flex flex-wrap align-items-center gap-2" role="status" data-aviso-facturacao>
    <span class="flex-grow-1">{{ texto }}</span>
    <RouterLink v-if="auth.podeVer('facturacao')" :to="{ name: 'facturacao' }" class="btn btn-sm btn-outline-dark">Ver quais são</RouterLink>
    <span v-else class="small">Fale com o director.</span>
  </div>
</template>
