<script setup>
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import PaginaPublica from '@/components/PaginaPublica.vue';
import { normalizarCodigo } from '@/util/verificacao.js';
import { verificacao } from '@/api/recursos/verificacao.js';
import { dataHora } from '@/util/formatar.js';

// Verificação pública de um documento emitido pelo PJschool (decisão 7): o QR do documento abre esta página com o
// código; também se pode escrever o código à mão. Mostra só o essencial para comparar com o papel.
const route = useRoute();
const router = useRouter();
const texto = ref(String(route.params.codigo ?? ''));
const documento = ref(null);
const naoEncontrado = ref(false);
const erro = ref('');
const ocupado = ref(false);

async function verificar() {
  documento.value = null;
  naoEncontrado.value = false;
  erro.value = '';
  const codigo = normalizarCodigo(texto.value);
  if (!codigo) { erro.value = 'O código tem 12 letras e algarismos, por exemplo ABCD-EFGH-JKMN.'; return; }
  ocupado.value = true;
  try {
    documento.value = await verificacao.documento(codigo);
    if (route.params.codigo !== codigo) router.replace({ name: 'verificar', params: { codigo } });
  } catch (e) {
    if (e.estado === 404) naoEncontrado.value = true;
    else erro.value = e.message || 'Não foi possível verificar agora. Tente de novo.';
  } finally {
    ocupado.value = false;
  }
}

onMounted(() => { if (texto.value) verificar(); });
</script>

<template>
  <PaginaPublica titulo="Verificar um documento" subtitulo="Certificados e declarações emitidos pelo PJschool">
    <form class="mb-3" @submit.prevent="verificar">
      <label class="form-label" for="v-codigo">Código de verificação</label>
      <div class="input-group">
        <input id="v-codigo" v-model="texto" class="form-control text-uppercase" placeholder="ABCD-EFGH-JKMN" autocomplete="off" maxlength="30" />
        <button type="submit" class="btn btn-primary" :disabled="ocupado">Verificar</button>
      </div>
      <div class="form-text">Está impresso no documento, por baixo do código QR.</div>
    </form>
    <div v-if="erro" class="alert alert-warning" role="alert">{{ erro }}</div>
    <div v-if="naoEncontrado" class="alert alert-danger" role="alert">
      <strong>Não há nenhum documento com este código.</strong> Confira o código; se estiver certo, o documento não foi emitido pelo PJschool.
    </div>
    <div v-if="documento" class="alert alert-success" role="status">
      <p class="fw-semibold mb-2">Documento válido, emitido pelo PJschool.</p>
      <dl class="row mb-0 small">
        <dt class="col-5">Documento</dt><dd class="col-7">{{ documento.documento }} n.º {{ documento.numero }}</dd>
        <dt class="col-5">Aluno</dt><dd class="col-7">{{ documento.aluno }}</dd>
        <template v-if="documento.curso"><dt class="col-5">Curso</dt><dd class="col-7">{{ documento.curso }}</dd></template>
        <template v-if="documento.mediaFinal !== null"><dt class="col-5">Média final</dt><dd class="col-7">{{ documento.mediaFinal }} valores</dd></template>
        <dt class="col-5">Escola</dt><dd class="col-7">{{ documento.escola }}<template v-if="documento.municipio">, {{ documento.municipio }}</template></dd>
        <dt class="col-5">Emitido em</dt><dd class="col-7">{{ dataHora(documento.emitidoEm) }}</dd>
      </dl>
      <p class="small mb-0 mt-2">Compare com o papel: o documento só vale com a assinatura e o carimbo da escola.</p>
    </div>
  </PaginaPublica>
</template>
