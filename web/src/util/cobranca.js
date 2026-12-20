// Página «Cobrança e palavras-passe» do administrador da plataforma: textos e contas sem Vue (testáveis).

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** Referência sugerida para uma nota nova: o mês corrente («Dezembro de 2026»). */
export function referenciaSugerida(data = new Date()) {
  return `${MESES[data.getMonth()]} de ${data.getFullYear()}`;
}

/**
 * Lê um preço escrito pelo administrador («1500», «1 500,50», «1500.5»). Devolve o número com 2 casas,
 * null quando o campo está vazio, ou NaN quando não é um preço válido.
 */
export function lerPreco(texto) {
  const t = String(texto ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(/kz$/i, '');
  if (!t) return null;
  // «1.500,50» (milhares com ponto) ou «1500,5» (vírgula decimal)
  const normal = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  if (!/^\d+(\.\d{1,2})?$/.test(normal)) return Number.NaN;
  return Math.round(Number(normal) * 100) / 100;
}

/** Valor a cobrar: alunos × preço, com 2 casas. */
export const valorCobranca = (alunos, preco) => Math.round((alunos ?? 0) * (preco ?? 0) * 100) / 100;

/** Pode gerar a nota? Devolve o motivo quando não pode (null quando pode). */
export function motivoSemNota(escola) {
  if (!(escola.precoAluno > 0)) return 'Defina o preço por aluno.';
  if (!escola.alunosMatriculados) return 'Sem alunos matriculados no ano lectivo activo.';
  return null;
}

export const ESTADOS_NOTA = { por_pagar: 'Por pagar', paga: 'Paga' };

/** Texto de confirmação antes de gerar a nota de cobrança. */
export function textoConfirmacaoNota({ escola, alunos, preco, total, referencia, kz }) {
  return [
    `Gerar a nota de cobrança de "${escola}" (${referencia})?`,
    '',
    `${alunos} ${alunos === 1 ? 'aluno matriculado' : 'alunos matriculados'} × ${kz(preco)} = ${kz(total)}.`,
    'A nota guarda estes números: mudar depois o preço ou as matrículas não a altera.',
  ].join('\n');
}

/** Texto de confirmação antes de mudar o estado de uma nota. */
export function textoConfirmacaoPagamento({ numeroTexto, escola, paga }) {
  return paga
    ? `Registar a nota ${numeroTexto} de "${escola}" como paga?`
    : `Voltar a pôr a nota ${numeroTexto} de "${escola}" como não paga?`;
}
