// Mudar o director de uma escola (painel do administrador da plataforma, página Escolas).

export const FUNCOES = {
  subdirector_pedagogico: 'Subdirector(a) pedagógico(a)',
  subdirector_administrativo: 'Subdirector(a) administrativo(a)',
  secretaria: 'Secretaria',
  coordenador: 'Coordenação',
  professor: 'Professor(a)',
};

/** O que pode acontecer ao director actual: por omissão a conta fica desactivada (a conta e o histórico ficam). */
export const OPCOES_ANTERIOR = [
  { valor: 'desactivar', texto: 'Perde o acesso: a conta fica desactivada (o histórico fica)' },
  ...Object.entries(FUNCOES).map(([valor, f]) => ({ valor, texto: `Fica na escola como ${f}` })),
];

/** Corpo do pedido POST /plataforma/escolas/:id/director/mudar a partir do formulário. */
export function corpoMudanca(form) {
  const novo = form.modo === 'equipa'
    ? { utilizadorId: form.utilizadorId }
    : { nome: form.nome.trim(), email: form.email.trim(), ...(form.telefone?.trim() ? { telefone: form.telefone.trim() } : {}) };
  return { novo, anterior: form.anterior || 'desactivar' };
}

/** O formulário tem o que é preciso para enviar? */
export function podeMudar(form) {
  if (form.modo === 'equipa') return Boolean(form.utilizadorId);
  return form.nome.trim().length >= 3 && /\S+@\S+\.\S+/.test(form.email.trim());
}

/** Texto da confirmação antes de trocar (o administrador lê exactamente o que vai acontecer). */
export function textoConfirmacao({ escola, actuais = [], novoNome, anterior }) {
  const linhas = [`Mudar o director de "${escola}"?`, '', `Novo director: ${novoNome}. Recebe uma palavra-passe provisória e tem de a trocar no primeiro acesso.`];
  if (actuais.length) {
    const nomes = actuais.map((a) => a.nome).join(', ');
    linhas.push(anterior === 'desactivar' || !anterior
      ? `${nomes} perde o acesso de director e a conta fica desactivada. A conta e o histórico ficam.`
      : `${nomes} perde o acesso de director e fica na escola como ${FUNCOES[anterior] ?? anterior}.`);
    linhas.push('As sessões abertas de ambos terminam.');
  }
  return linhas.join('\n');
}

/** Texto da confirmação antes de redefinir a palavra-passe do director (o administrador lê o que vai acontecer). */
export function textoConfirmacaoPalavraPasse({ escola, director, comPedido = false }) {
  return [
    `Redefinir a palavra-passe de ${director}, director de "${escola}"?`,
    '',
    'A palavra-passe actual deixa de servir e as sessões abertas terminam.',
    'É gerada uma palavra-passe provisória, mostrada uma só vez, que o director troca no primeiro acesso.',
    comPedido ? 'O pedido assinado e carimbado que anexou fica guardado com a redefinição, que fica na auditoria da escola.'
      : 'Sem pedido assinado anexado. A redefinição fica na auditoria da escola.',
  ].join('\n');
}
