import { bytesDataUrl, medidasReduzidas } from '@/util/quadroHonra.js';

// Pedido de redefinição da palavra-passe do director, assinado e carimbado: PDF ou fotografia, até 800 KB
// (como a API aceita). A fotografia é reduzida no navegador; o PDF vai como está.

export const MAX_PEDIDO = 800000;
export const FORMATOS_PEDIDO = 'application/pdf,image/jpeg,image/png,image/webp';
const LADOS = [2000, 1600, 1200];
const QUALIDADES = [0.8, 0.7, 0.6, 0.5];

/** É um PDF? (pelo tipo ou, se o navegador não disser, pela extensão) */
export const ehPdf = (ficheiro) => ficheiro.type === 'application/pdf' || (!ficheiro.type && /\.pdf$/i.test(ficheiro.name ?? ''));

/** O primeiro «data:...» que é PDF ou JPEG e cabe no limite. */
export function escolherPedido(candidatos) {
  return candidatos.find((u) => /^data:(application\/pdf|image\/jpeg);base64,/.test(u) && bytesDataUrl(u) <= MAX_PEDIDO) ?? null;
}

const lerDataUrl = (ficheiro) => new Promise((ok, falha) => {
  const leitor = new FileReader();
  leitor.onload = () => ok(String(leitor.result));
  leitor.onerror = () => falha(new Error('Não foi possível ler o ficheiro.'));
  leitor.readAsDataURL(ficheiro);
});

/** Lê o ficheiro escolhido e devolve { ficheiro: «data:...», nome } pronto a enviar. */
export async function lerPedidoAssinado(ficheiro) {
  if (ehPdf(ficheiro)) {
    if (ficheiro.size > MAX_PEDIDO) throw new Error('O PDF tem mais de 800 KB. Digitalize-o com menos qualidade ou envie uma fotografia.');
    const url = (await lerDataUrl(ficheiro)).replace(/^data:[^;]*;/, 'data:application/pdf;');
    return { ficheiro: url, nome: ficheiro.name };
  }
  if (!/^image\/(jpeg|png|webp)$/.test(ficheiro.type)) throw new Error('Escolha um PDF ou uma fotografia (JPEG, PNG ou WebP).');
  const imagem = await createImageBitmap(ficheiro);
  const tela = document.createElement('canvas');
  const g = tela.getContext('2d');
  const candidatos = [];
  for (const lado of LADOS) {
    const { largura, altura } = medidasReduzidas(imagem.width, imagem.height, lado);
    tela.width = largura;
    tela.height = altura;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, largura, altura);
    g.drawImage(imagem, 0, 0, largura, altura);
    for (const q of QUALIDADES) candidatos.push(tela.toDataURL('image/jpeg', q));
    if (escolherPedido(candidatos)) break;
  }
  imagem.close?.();
  const certo = escolherPedido(candidatos);
  if (!certo) throw new Error('Não foi possível reduzir esta fotografia. Escolha outra.');
  return { ficheiro: certo, nome: ficheiro.name };
}
