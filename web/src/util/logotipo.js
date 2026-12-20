import { bytesDataUrl, medidasReduzidas } from '@/util/quadroHonra.js';

// Logótipo da escola: reduzido no navegador antes de enviar (lado maior de 320 px, até 70 KB, como a API aceita).

export const LADO_LOGOTIPO = 320;
export const MAX_LOGOTIPO = 70000;
export const FORMATOS_LOGOTIPO = 'image/png,image/jpeg,image/webp';

/**
 * Reduz a imagem escolhida. Tenta primeiro PNG (mantém o fundo transparente), depois WebP e, por fim, JPEG
 * sobre fundo branco com qualidade a baixar até caber. Devolve o «data:image/...;base64,...».
 */
export async function reduzirLogotipo(ficheiro) {
  const imagem = await createImageBitmap(ficheiro);
  const { largura, altura } = medidasReduzidas(imagem.width, imagem.height, LADO_LOGOTIPO);
  const tela = document.createElement('canvas');
  tela.width = largura;
  tela.height = altura;
  const g = tela.getContext('2d');
  g.drawImage(imagem, 0, 0, largura, altura);
  const candidatos = [tela.toDataURL('image/png'), tela.toDataURL('image/webp', 0.9)];
  // JPEG não tem transparência: fundo branco por baixo
  g.globalCompositeOperation = 'destination-over';
  g.fillStyle = '#fff';
  g.fillRect(0, 0, largura, altura);
  imagem.close?.();
  for (const q of [0.9, 0.8, 0.65, 0.5]) candidatos.push(tela.toDataURL('image/jpeg', q));
  const certo = escolherLogotipo(candidatos);
  if (!certo) throw new Error('Não foi possível reduzir esta imagem. Escolha outra.');
  return certo;
}

/** O primeiro candidato que é PNG, WebP ou JPEG e cabe no limite (o navegador pode não saber fazer WebP). */
export function escolherLogotipo(candidatos) {
  return candidatos.find((u) => /^data:image\/(png|webp|jpeg);base64,/.test(u) && bytesDataUrl(u) <= MAX_LOGOTIPO) ?? null;
}
