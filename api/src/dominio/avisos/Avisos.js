/**
 * Os avisos (Fase 3, domínio): o texto e a chave de cada aviso ao portal do encarregado e do aluno, e do
 * lembrete da direcção aos professores. A chave evita repetições (o mesmo aviso não se cria duas vezes).
 * Responsabilidade única: só o conteúdo; quem grava é o repositório. A forma de escrever datas e valores
 * vem de fora (inversão de dependências: o domínio não depende de src/util).
 *
 * @param {{ dataCurta: (iso: string) => string, kwanzas: (valor: number) => string }} formato
 */
export const criarAvisos = ({ dataCurta, kwanzas }) => ({
  /** Um aviso por aluno activo da turma quando um trimestre é publicado. */
  notasPublicadas(turmaId, trimestre) {
    return {
      tipo: 'notas_publicadas', titulo: `Notas do ${trimestre}.º trimestre publicadas`,
      mensagem: `As notas do ${trimestre}.º trimestre já podem ser consultadas no portal.`, chave: `notas:${turmaId}:${trimestre}`,
    };
  },

  /** O aluno chegou ao limite de faltas injustificadas na disciplina, no trimestre. */
  faltasInjustificadas({ nome, disciplina, total, matricula }, disciplinaId, trimestre) {
    return {
      tipo: 'faltas_injustificadas', titulo: `Faltas injustificadas a ${disciplina}`,
      mensagem: `${nome} já tem ${total} faltas injustificadas a ${disciplina} no ${trimestre}.º trimestre. `
        + 'Para justificar, fale com o(a) director(a) de turma.',
      chave: `faltas:${matricula}:${disciplinaId}:${trimestre}`,
    };
  },

  /** Falta vermelha: aviso imediato com a ocorrência. */
  faltaDisciplinar(falta) {
    return {
      tipo: 'falta_disciplinar', titulo: `Falta vermelha (disciplinar) a ${falta.disciplina}`,
      mensagem: `${falta.aluno} teve falta disciplinar a ${falta.disciplina} em ${dataCurta(falta.data)}: ${falta.ocorrencia}`,
      chave: `disciplinar:${falta.id}`,
    };
  },

  /** Recibo emitido ou anulado. */
  recibo({ pagamentoId, numeroTexto, total, anulado, motivo }) {
    return anulado
      ? { tipo: 'recibo', titulo: `Recibo n.º ${numeroTexto} anulado`,
          mensagem: `O recibo n.º ${numeroTexto} foi anulado pela escola: ${motivo}`, chave: `recibo-anulado:${pagamentoId}` }
      : { tipo: 'recibo', titulo: `Pagamento recebido: recibo n.º ${numeroTexto}`,
          mensagem: `A escola recebeu ${kwanzas(total)}. O recibo pode ser descarregado na secção de propinas.`, chave: `recibo:${pagamentoId}` };
  },

  /** Um documento no lugar de um rejeitado pela AGT, ou uma nota de crédito sobre uma factura. Tira-se na secção de propinas. */
  facturaCorrigida({ documentoId, numero, factura, credito, substitui }) {
    const chave = `documento:${documentoId}`;
    if (credito === null) {
      return { tipo: 'recibo', titulo: `Nova factura: ${numero}`, chave,
        mensagem: `A factura ${numero} substitui a ${substitui}, que deixou de valer. Já pode tirá-la na secção de propinas.` };
    }
    return { tipo: 'recibo', titulo: `Nota de crédito ${numero}`, chave,
      mensagem: `A escola passou uma nota de crédito de ${kwanzas(credito)} sobre a factura ${factura}${substitui ? `, no lugar da ${substitui}` : ''}. Já pode tirá-la na secção de propinas.` };
  },

  /** Propina vencida e por pagar (não tem uma acção que a origine: cria-se quando o portal é aberto). */
  propinaEmAtraso({ id, descricao, nome, valor, vencimento }) {
    return {
      tipo: 'propina_atraso', titulo: `Em atraso: ${descricao}`,
      mensagem: `${descricao} de ${nome} (${kwanzas(valor)}) venceu a ${dataCurta(vencimento)} e ainda não está paga.`,
      chave: `propina:${id}`,
    };
  },

  /** A lista de avisos com quantos estão por ler. */
  resumo(avisos) { return { naoLidos: avisos.filter((a) => !a.lido).length, avisos }; },

  /** Texto do lembrete de um professor: as turmas e disciplinas que faltam, com quantos alunos, e o prazo. */
  lembreteNotas(trimestre, prazo, linhas) {
    const partes = linhas.map((l) => `${l.turma.designacao}, ${l.disciplina.nome} (${l.emFalta} ${l.emFalta === 1 ? 'aluno' : 'alunos'})`);
    return {
      titulo: `Notas em falta no ${trimestre}.º trimestre`,
      mensagem: `A direcção pede que lance as notas que faltam: ${partes.join('; ')}.`
        + (prazo ? ` O prazo é ${dataCurta(prazo)}.` : ''),
    };
  },

  /** Os professores com notas em falta nas turmas por publicar, cada um com as suas linhas. */
  professoresComNotasEmFalta(linhas) {
    const porProfessor = new Map();
    for (const l of linhas) {
      if (l.publicado || l.emFalta <= 0 || !l.professor?.utilizador) continue;
      const p = porProfessor.get(l.professor.utilizador) ?? { utilizador: l.professor.utilizador, nome: l.professor.nome, linhas: [] };
      p.linhas.push(l);
      porProfessor.set(p.utilizador, p);
    }
    return [...porProfessor.values()];
  },

  /** Um lembrete por professor e por dia: repetir no mesmo dia não volta a avisar quem já foi avisado. */
  chaveLembrete(anoLectivoId, trimestre, dia) { return `lembrete-notas:${anoLectivoId}:${trimestre}:${dia}`; },
});
