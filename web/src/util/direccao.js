import { kz as valorKz } from './formatar.js';

// Regras de apresentação das ferramentas da direcção (sem Vue, para se poderem testar):
// acompanhamento pedagógico, devedores, relatório do mês e pedidos de documentos.

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const dataCurta = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const primeiroNome = (nome = '') => nome.replace(/\(.*?\)/g, '').trim().split(/\s+/)[0] ?? '';

export const SEPARADORES_ACOMPANHAMENTO = [
  { id: 'lancamento', texto: 'Lançamento' },
  { id: 'aproveitamento', texto: 'Aproveitamento' },
  { id: 'risco', texto: 'Em risco' },
];

/** Cor de uma percentagem: verde a partir de 75 %, laranja a partir de 50 %, vermelho abaixo. */
export function nivelPercentagem(p) {
  if (p === null || p === undefined) return 'neutro';
  if (p >= 75) return 'bom';
  if (p >= 50) return 'medio';
  return 'fraco';
}

/** O prazo do trimestre: «Fecha daqui a 3 dias (18/12)», «Fecha hoje», «Fechou a 18/12». */
export function textoPrazo(prazo, dias) {
  if (!prazo || dias === null || dias === undefined) return { texto: '', nivel: 'normal' };
  const [, m, d] = prazo.split('-');
  if (dias < 0) return { texto: `Fechou a ${d}/${m}`, nivel: 'fechado' };
  if (dias === 0) return { texto: 'Fecha hoje', nivel: 'urgente' };
  if (dias === 1) return { texto: `Fecha amanhã (${d}/${m})`, nivel: 'urgente' };
  return { texto: `Fecha daqui a ${dias} dias (${d}/${m})`, nivel: dias <= 7 ? 'breve' : 'normal' };
}

/** Filtra as linhas do lançamento: só as em atraso (por lançar e por publicar) e/ou só uma classe. */
export function filtrarLancamento(linhas, { atrasados = false, classe = '' } = {}) {
  return (linhas ?? []).filter((l) => (!atrasados || (l.emFalta > 0 && !l.publicado)) && (!classe || l.classe === classe));
}

/**
 * Turmas prontas a publicar o trimestre: todas as disciplinas com as notas lançadas, com alunos e ainda por
 * publicar (a publicação em lote do acompanhamento). A API volta a verificar cada turma ao publicar.
 * @returns {{ id: string, designacao: string, alunos: number }[]}
 */
export function turmasProntas(linhas, { classe = '' } = {}) {
  const turmas = new Map();
  for (const l of linhas ?? []) {
    if (classe && l.classe !== classe) continue;
    if (!turmas.has(l.turma.id)) turmas.set(l.turma.id, { id: l.turma.id, designacao: l.turma.designacao, alunos: l.alunos, publicado: l.publicado, emFalta: 0 });
    turmas.get(l.turma.id).emFalta += l.emFalta;
  }
  return [...turmas.values()].filter((t) => !t.publicado && t.alunos > 0 && t.emFalta === 0)
    .map(({ id, designacao, alunos }) => ({ id, designacao, alunos }));
}

/** Texto do resultado da publicação em lote: «3 turmas publicadas. Não foi possível publicar: 9.ª A (Faltam 5 notas…).» */
export function textoPublicacaoLote(r, nomes = {}) {
  const partes = [];
  if (r.publicadas.length) partes.push(`${plural(r.publicadas.length, 'turma publicada', 'turmas publicadas')}. Os encarregados já podem ver as notas.`);
  if (r.falhadas.length) {
    partes.push(`Não foi possível publicar: ${r.falhadas.map((f) => `${nomes[f.turma] ?? 'turma'} (${f.motivo.replace(/\.$/, '')})`).join('; ')}.`);
  }
  return partes.join(' ');
}

/** Resultado do lembrete na app aos professores em atraso (POST /acompanhamento/lembretes). */
export function textoLembretes(r) {
  if (!r.avisados && !r.jaAvisados) return 'Nenhum professor com notas em falta para avisar.';
  const partes = [];
  if (r.avisados) partes.push(`${plural(r.avisados, 'professor avisado', 'professores avisados')} na app. O lembrete aparece no Início de cada um.`);
  if (r.jaAvisados) partes.push(`${plural(r.jaAvisados, 'professor já tinha', 'professores já tinham')} sido avisado${r.jaAvisados === 1 ? '' : 's'} hoje.`);
  return partes.join(' ');
}

/**
 * As linhas em atraso agrupadas por professor, para lembrar cada um de uma vez:
 * [{ nome, telefoneNormalizado, emFalta, itens: [{ turma, sigla, emFalta }] }], quem tem mais em falta primeiro.
 */
export function atrasosPorProfessor(linhas) {
  const grupos = new Map();
  for (const l of linhas ?? []) {
    if (!(l.emFalta > 0) || l.publicado) continue;
    const chave = l.professor?.nome ?? '';
    if (!grupos.has(chave)) {
      grupos.set(chave, { nome: l.professor?.nome ?? null, telefoneNormalizado: l.professor?.telefoneNormalizado ?? null, emFalta: 0, itens: [] });
    }
    const g = grupos.get(chave);
    g.emFalta += l.emFalta;
    g.itens.push({ turma: l.turma.designacao, sigla: l.disciplina.sigla, emFalta: l.emFalta });
  }
  return [...grupos.values()].sort((a, b) => (a.nome === null) - (b.nome === null) || b.emFalta - a.emFalta || (a.nome ?? '').localeCompare(b.nome ?? '', 'pt'));
}

/** Mensagem de lembrete para o WhatsApp do professor. */
export function mensagemProfessor(grupo, trimestre, prazo) {
  const lista = grupo.itens.map((i) => `${i.turma} – ${i.sigla} (${plural(i.emFalta, 'aluno', 'alunos')})`).join('; ');
  const fim = prazo ? ` O prazo termina a ${dataCurta(prazo)}.` : '';
  return `Bom dia, professor(a) ${primeiroNome(grupo.nome)}. Faltam lançar as notas do ${trimestre}.º trimestre: ${lista}.${fim} Obrigado. — Direcção pedagógica`;
}

/** Ligação do WhatsApp com a mensagem já escrita (ou null sem número). */
export const ligacaoWhatsApp = (telefoneNormalizado, mensagem) =>
  (telefoneNormalizado ? `https://wa.me/${telefoneNormalizado}?text=${encodeURIComponent(mensagem)}` : null);

/** Mensagem para o encarregado de um aluno com propinas em atraso. */
export function mensagemDevedor(d, escola) {
  const quem = d.encarregado?.nome ? primeiroNome(d.encarregado.nome) : '';
  const meses = d.descricoes ? ` (${d.descricoes})` : '';
  return `Bom dia${quem ? `, ${quem}` : ''}. ${escola ? `A ${escola} informa` : 'Informamos'} que o(a) aluno(a) ${d.nome} tem `
    + `${plural(d.cobrancas, 'pagamento em atraso', 'pagamentos em atraso')}${meses}, no valor de ${valorKz(d.total)}. `
    + 'Pedimos que regularize na secretaria. Obrigado.';
}

/** Variação face ao mês anterior: «+12 % face a Novembro», «sem recebimentos no mês anterior». */
export function textoVariacao(variacao, nomeMesAnterior) {
  if (variacao === null || variacao === undefined) return 'Sem recebimentos no mês anterior';
  if (variacao === 0) return `Igual a ${nomeMesAnterior}`;
  return `${variacao > 0 ? '+' : ''}${variacao} % face a ${nomeMesAnterior}`;
}

/** Nome do mês de 'aaaa-mm': «Novembro». */
export function nomeDoMes(mes) {
  const n = Number(mes?.slice(5, 7));
  return ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'][n - 1] ?? '';
}

// ---------------------------------------------------------------- Pedidos de documentos

export const TIPOS_DOCUMENTO = {
  declaracao_frequencia: 'Declaração de frequência', declaracao_notas: 'Declaração com notas',
  certificado: 'Certificado', termo: 'Termo de frequência', historico: 'Histórico escolar', outro: 'Outro',
};

export const ESTADOS_PEDIDO = {
  pendente: { texto: 'Pendente', classe: 'text-bg-warning' },
  pronto: { texto: 'Pronto', classe: 'text-bg-primary' },
  entregue: { texto: 'Entregue', classe: 'text-bg-success' },
  cancelado: { texto: 'Cancelado', classe: 'text-bg-secondary' },
};

/** As acções de um pedido no estado em que está (a primeira é a principal). */
export function accoesPedido(estado) {
  return {
    pendente: [{ estado: 'pronto', texto: 'Marcar como pronto' }, { estado: 'cancelado', texto: 'Cancelar' }],
    pronto: [{ estado: 'entregue', texto: 'Entregue' }, { estado: 'pendente', texto: 'Voltar a pendente' }],
  }[estado] ?? [];
}

/** Prazo de um pedido: em atraso (passou), hoje, ou nada. */
export function prazoPedido(prazo, estado, hoje = new Date().toISOString().slice(0, 10)) {
  if (!prazo || !['pendente', 'pronto'].includes(estado)) return null;
  if (prazo < hoje) return { texto: `Atrasado (${dataCurta(prazo)})`, nivel: 'atraso' };
  if (prazo === hoje) return { texto: 'Para hoje', nivel: 'hoje' };
  return { texto: `Até ${dataCurta(prazo)}`, nivel: 'normal' };
}

/** Mensagem a avisar quem pediu que o documento está pronto. */
export function mensagemPronto(p, escola) {
  return `Bom dia. ${escola ? `A ${escola} informa` : 'Informamos'} que o documento «${p.tipoNome}» de ${p.aluno.nome} está pronto. `
    + 'Pode levantá-lo na secretaria. Obrigado.';
}

/** Telefone só com dígitos e o indicativo (923 456 789 → 244923456789), como na API. */
export function normalizarTelefone(texto) {
  const d = String(texto ?? '').replace(/\D/g, '');
  if (/^9\d{8}$/.test(d)) return `244${d}`;
  if (d.startsWith('00')) return d.slice(2);
  return d || null;
}
