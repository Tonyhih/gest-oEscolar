// Ajudas de apresentação dos comunicados livres (sem regras de negócio): os nomes dos estados, o texto de cada
// destino e a ligação para enviar por WhatsApp. Num só sítio, para a lista, a página e o editor mostrarem o mesmo.

/** Os estados de um comunicado e como se mostram (texto e classe do «badge» do Bootstrap). */
export const ESTADOS_COMUNICADO = {
  rascunho: { texto: 'Rascunho', classe: 'text-bg-secondary' },
  publicado: { texto: 'Publicado', classe: 'text-bg-success' },
  arquivado: { texto: 'Arquivado', classe: 'text-bg-light text-dark' },
};

export const PERFIS_DESTINO = { aluno: 'Alunos', encarregado: 'Encarregados' };

/**
 * O texto de um destino para a pessoa ler. Para as turmas e os níveis (classes) usa os nomes que vierem nos
 * mapas; se não houver nome, mostra uma etiqueta genérica (sem deixar o id à vista).
 * @param {{ tipo: string, ref?: string|null }} destino
 * @param {{ turmas?: Record<string,string>, niveis?: Record<string,string> }} [nomes]
 */
export function textoDestino(destino, { turmas = {}, niveis = {} } = {}) {
  switch (destino.tipo) {
    case 'escola': return 'Toda a escola';
    case 'perfil': return PERFIS_DESTINO[destino.ref] ?? 'Perfil';
    case 'turma': return turmas[destino.ref] ? `Turma ${turmas[destino.ref]}` : 'Turma';
    case 'nivel': return niveis[destino.ref] ? `Nível ${niveis[destino.ref]}` : 'Nível';
    default: return 'Destino';
  }
}

/** Todos os destinos de um comunicado num texto só, separados por vírgulas. */
export function descreverDestinos(destinos = [], nomes = {}) {
  if (!destinos.length) return '—';
  return destinos.map((d) => textoDestino(d, nomes)).join(', ');
}

/** Ligação para abrir o WhatsApp com o comunicado já escrito (sem número: a pessoa escolhe a quem envia). */
export function ligacaoWhatsAppComunicado(titulo, mensagem) {
  return `https://wa.me/?text=${encodeURIComponent(`${titulo}\n\n${mensagem}`)}`;
}
