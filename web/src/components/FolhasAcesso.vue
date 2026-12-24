<script setup>
import { onBeforeUnmount, ref } from 'vue';
import { enderecoBase, ligacaoEntrada, telefoneLegivel } from '@/util/acessoPortal.js';
import { imagemQr } from '@/util/qr.js';
import { useAplicacaoEscondida } from '@/composables/useAplicacaoEscondida.js';

// Folhas de acesso ao portal para imprimir (uma por encarregado, duas por página A4): a conta já está
// activa; o QR abre o ecrã de entrada com o utilizador escrito (a palavra-passe nunca vai no QR). As folhas dos alunos
// (com `aluno` e sem `encarregado`) levam o n.º de processo e tratam o aluno por «tu».
const folhas = ref([]);
const qrs = ref({});
const escondida = useAplicacaoEscondida(); // com o PIN pedido, a folha também sai da página

async function imprimir(lista) {
  const mapa = {};
  for (const f of lista) {
    if (f.tipo === 'utilizador') continue; // sem QR: a palavra-passe não vai num endereço
    const ligacao = f.encarregado ? ligacaoEntrada('encarregado', telefoneLegivel(f.encarregado.telefoneNormalizado))
      : ligacaoEntrada('aluno', f.aluno.numeroProcesso);
    mapa[f.codigo] = await imagemQr(ligacao, { errorCorrectionLevel: 'M' });
  }
  qrs.value = mapa;
  folhas.value = lista;
  document.documentElement.classList.add('a-imprimir-folhas');
  // Espera que as folhas estejam no ecrã antes de abrir a janela de impressão
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  window.print();
}
// O aviso «afterprint» chega quando se imprime e quando se cancela. A partir daí as folhas já não saem no papel (sem a
// classe, imprime-se a página), por isso as palavras-passe também não ficam no HTML. Imprimir de novo volta a pô-las.
const limpar = () => {
  document.documentElement.classList.remove('a-imprimir-folhas');
  folhas.value = [];
  qrs.value = {}; // as chaves deste mapa são as palavras-passe
};
window.addEventListener('afterprint', limpar);
onBeforeUnmount(() => { window.removeEventListener('afterprint', limpar); limpar(); });

defineExpose({ imprimir });
</script>

<template>
  <Teleport to="body" :disabled="escondida">
    <div class="folhas-impressao" aria-hidden="true">
      <article v-for="f in folhas" :key="f.codigo ?? f.utilizador" class="folha">
        <header>
          <strong class="escola">{{ f.escola.nome }}</strong>
          <span>Acesso ao portal PJschool</span>
        </header>
        <div class="corpo">
          <div v-if="!f.encarregado" class="texto">
            <p class="para">Para: <strong>{{ f.aluno.nome }}</strong>{{ f.aluno.turma ? ` (${f.aluno.turma})` : '' }}</p>
            <ol>
              <li>Aponta a câmara ao código QR (ou abre <strong>{{ enderecoBase() }}</strong> e carrega em «Aluno»).</li>
              <li>Entra com o teu n.º de processo e a palavra-passe abaixo.</li>
              <li>Se quiseres, muda a palavra-passe no teu perfil.</li>
            </ol>
            <p class="sem-qr">N.º de processo</p>
            <p class="codigo">{{ f.aluno.numeroProcesso }}</p>
            <p class="sem-qr">Palavra-passe</p>
            <p class="codigo">{{ f.codigo }}</p>
            <p class="validade">A tua conta já está activa. Não partilhes este papel.</p>
          </div>
          <div v-else-if="f.tipo === 'utilizador'" class="texto" data-folha-utilizador>
            <p class="para">Para: <strong>{{ f.encarregado.nome }}</strong></p>
            <p class="educandos">Educando(s): {{ f.alunos.map((a) => a.turma ? `${a.nome} (${a.turma})` : a.nome).join(', ') }}</p>
            <ol>
              <li>Abra <strong>{{ enderecoBase() }}</strong> e carregue em «Encarregado».</li>
              <li>Escreva o utilizador e a palavra-passe abaixo.</li>
              <li>Se quiser, mude a palavra-passe no seu perfil.</li>
            </ol>
            <p class="sem-qr">Utilizador</p>
            <p class="codigo">{{ f.utilizador }}</p>
            <p class="sem-qr">Palavra-passe</p>
            <p class="codigo">{{ f.palavraPasse }}</p>
            <p class="validade">Não partilhe este papel. Se o perder, peça à escola uma palavra-passe nova.</p>
          </div>
          <div v-else class="texto">
            <p class="para">Para: <strong>{{ f.encarregado.nome }}</strong></p>
            <p class="educandos">Educando(s): {{ f.alunos.map((a) => a.turma ? `${a.nome} (${a.turma})` : a.nome).join(', ') }}</p>
            <ol>
              <li>Aponte a câmara ao código QR (ou abra <strong>{{ enderecoBase() }}</strong> e carregue em «Encarregado»).</li>
              <li>Entre com o seu número de telemóvel e a palavra-passe abaixo.</li>
              <li>Pronto! Se quiser, mude a palavra-passe no seu perfil.</li>
            </ol>
            <p class="sem-qr">Telemóvel</p>
            <p class="codigo">{{ telefoneLegivel(f.encarregado.telefoneNormalizado) }}</p>
            <p class="sem-qr">Palavra-passe</p>
            <p class="codigo">{{ f.codigo }}</p>
            <p class="validade">A sua conta já está activa. Não partilhe este papel.</p>
          </div>
          <div v-if="f.tipo !== 'utilizador'" class="qr"><img :src="qrs[f.codigo]" alt="Código QR para abrir a entrada no portal"></div>
        </div>
      </article>
    </div>
  </Teleport>
</template>

<style>
.folhas-impressao { display: none; }
@media print {
  html.a-imprimir-folhas #app { display: none !important; }
  html.a-imprimir-folhas .folhas-impressao { display: block; }
  html.a-imprimir-folhas body { background: #fff; }
  @page { size: A4; margin: 12mm; }
  .folha {
    height: 128mm; box-sizing: border-box; padding: 8mm 9mm; margin-bottom: 8mm;
    border: 1px dashed #777; border-radius: 4mm; break-inside: avoid; font-family: system-ui, sans-serif; color: #111;
  }
  .folha:nth-child(2n) { break-after: page; }
  .folha header { display: flex; justify-content: space-between; align-items: baseline; gap: 4mm;
    border-bottom: 2px solid #0d47a1; padding-bottom: 2mm; margin-bottom: 4mm; font-size: 10pt; color: #0d47a1; }
  .folha .escola { font-size: 12pt; }
  .folha .corpo { display: flex; gap: 8mm; align-items: flex-start; }
  .folha .texto { flex: 1; font-size: 10.5pt; line-height: 1.4; }
  .folha p { margin: 0 0 2mm; }
  .folha ol { margin: 2mm 0 3mm; padding-left: 5mm; }
  .folha .para { font-size: 12pt; }
  .folha .sem-qr { font-size: 9pt; color: #333; }
  .folha .codigo { font-family: ui-monospace, monospace; font-size: 22pt; font-weight: 700; letter-spacing: 1.5mm; margin: 2mm 0; }
  .folha .validade { font-size: 8.5pt; color: #444; }
  .folha .qr { width: 52mm; flex: none; }
  .folha .qr img { width: 100%; height: auto; display: block; }
}
</style>
