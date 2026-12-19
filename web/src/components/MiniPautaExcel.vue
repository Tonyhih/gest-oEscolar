<script setup>
import { ref, watch } from 'vue';
import IconeMenu from '@/components/IconeMenu.vue';
import { ACEITES_MINI_PAUTA, ErroFicheiro, conferirMiniPauta, lerFicheiroMiniPauta, modeloMiniPauta } from '@/util/miniPautaExcel.js';

// Barra «Mini-pauta em Excel» das grelhas de notas («Lançar notas» do professor e notas da turma, também no acesso
// mestre do director): descarregar o modelo já com as notas e carregá-lo preenchido. Quem usa a barra diz como se
// fazem o modelo e a aplicação à grelha; as notas carregadas ficam por gravar.
const props = defineProps({
  /** Dados do modelo (ver modeloMiniPauta), pedidos no momento de descarregar. */
  modelo: { type: Function, required: true },
  nomeFicheiro: { type: String, required: true },
  /** O que o ficheiro tem de ser: { disciplina, sigla, turma, trimestre }. */
  conferir: { type: Object, required: true },
  podeCarregar: { type: Boolean, default: false },
  /** Põe as notas lidas na grelha e devolve o resultado de aplicarMiniPauta. */
  aplicar: { type: Function, required: true },
  /** O que fazer a seguir, mostrado depois de carregar. */
  aSeguir: { type: String, default: 'Reveja e carregue em «Gravar».' },
  /** Muda quando muda a grelha (turma, disciplina, trimestre): apaga a mensagem anterior. */
  chave: { type: String, default: '' },
});

const estado = ref({ ocupado: false, erro: '', resumo: '' });
const ficheiro = ref(null);
watch(() => props.chave, () => { estado.value = { ocupado: false, erro: '', resumo: '' }; });

function descarregar() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([modeloMiniPauta(props.modelo())], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = props.nomeFicheiro;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
async function carregar(e) {
  const f = e.target.files?.[0];
  e.target.value = ''; // o mesmo ficheiro pode voltar a ser escolhido
  if (!f) return;
  estado.value = { ocupado: true, erro: '', resumo: '' };
  try {
    const dados = await lerFicheiroMiniPauta(f);
    const errado = conferirMiniPauta(dados.meta, props.conferir);
    if (errado) throw new ErroFicheiro(errado);
    if (!dados.alunos.length) throw new ErroFicheiro('O ficheiro não tem alunos na tabela da mini-pauta.');
    const r = props.aplicar(dados);
    const partes = [r.notas
      ? `${plural(r.notas, 'nota carregada', 'notas carregadas')} de ${plural(r.alunos, 'aluno', 'alunos')}. ${props.aSeguir}`
      : 'O ficheiro não traz notas novas: a grelha já tem estas notas.'];
    if (r.naoEncontrados.length) {
      const nomes = r.naoEncontrados.slice(0, 3).join(', ') + (r.naoEncontrados.length > 3 ? '…' : '');
      partes.push(`${r.naoEncontrados.length} ${r.naoEncontrados.length === 1 ? 'aluno não está' : 'alunos não estão'} nesta turma: ${nomes}.`);
    }
    if (r.bloqueadas) partes.push(`${plural(r.bloqueadas, 'nota ficou', 'notas ficaram')} de fora (coluna fechada).`);
    if (r.semColuna.length) partes.push(`Colunas que não são deste trimestre, ignoradas: ${r.semColuna.map((c) => c.replace(/^ac/, 'AV').toUpperCase()).join(', ')}.`);
    estado.value = { ocupado: false, erro: '', resumo: partes.join(' ') };
  } catch (err) {
    estado.value = { ocupado: false, erro: err instanceof ErroFicheiro ? err.message : 'Não foi possível ler o ficheiro. Escolha a mini-pauta em Excel (.xlsx).', resumo: '' };
  }
}
</script>

<template>
  <section class="excel" aria-label="Mini-pauta em Excel">
    <span class="excel-titulo"><IconeMenu nome="mapa-geral" :tamanho="16" />Mini-pauta em Excel</span>
    <button type="button" class="btn btn-sm btn-outline-primary" @click="descarregar">Descarregar modelo</button>
    <template v-if="podeCarregar">
      <button type="button" class="btn btn-sm btn-outline-primary" :disabled="estado.ocupado" @click="ficheiro.click()">
        {{ estado.ocupado ? 'A ler…' : 'Carregar do Excel' }}
      </button>
      <input ref="ficheiro" type="file" class="d-none" :accept="ACEITES_MINI_PAUTA" aria-label="Ficheiro da mini-pauta em Excel"
             @change="carregar" />
      <span class="excel-ajuda">Preencha o modelo no Excel e carregue-o aqui: as notas entram na grelha para rever e gravar.</span>
    </template>
  </section>
  <div v-if="estado.erro" class="alert alert-danger py-2 small" role="alert">{{ estado.erro }}</div>
  <div v-else-if="estado.resumo" class="excel-resumo" role="status">
    <span>{{ estado.resumo }}</span>
    <button type="button" class="btn-close btn-sm ms-auto" aria-label="Fechar" @click="estado.resumo = ''" />
  </div>
</template>

<style scoped>
.excel { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.6rem; margin-bottom: 0.75rem; }
.excel-titulo {
  display: inline-flex; align-items: center; gap: 0.4rem; margin-right: 0.25rem;
  font-size: 0.75rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--bs-secondary-color);
}
.excel-ajuda { flex-basis: 100%; font-size: 0.8125rem; color: var(--bs-secondary-color); }
.excel-resumo {
  display: flex; align-items: center; gap: 0.75rem; margin-bottom: 0.75rem; padding: 0.6rem 0.9rem; border-radius: 0.75rem;
  font-size: 0.875rem; background: var(--bs-primary-bg-subtle); color: var(--bs-primary-text-emphasis); border: 1px solid var(--bs-primary-border-subtle);
}
</style>
