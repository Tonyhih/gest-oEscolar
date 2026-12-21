import { RegraViolada, conflito, regra } from '../partilhado/erros.js';

/**
 * Histórico escolar (Fase 3, domínio, RF49): notas finais de classes anteriores ao uso do sistema.
 * Responsabilidade única: escala por classe, validação das notas e a forma de apresentar por classe.
 */
const PRIMARIO = ['1', '2', '3', '4', '5', '6'];

export const HistoricoEscolar = {
  /** Escala da classe: 0–10 no primário (1.ª a 6.ª), 0–20 nas outras. */
  escala(codigo) { return PRIMARIO.includes(codigo) ? 10 : 20; },

  /** Uma classe que o aluno já tem no sistema tem as notas nas pautas, não no histórico. */
  exigirForaDoSistema(classe, noSistema) {
    if (noSistema) throw conflito(`O aluno já tem a ${classe}.ª classe registada no sistema; as notas vêm das pautas.`);
  },

  /** As notas cabem na escala da classe e cada disciplina aparece uma vez. */
  validarNotas(classe, notas) {
    const escala = HistoricoEscolar.escala(classe);
    const detalhes = notas.flatMap((n, i) => (n.notaFinal > escala
      ? [{ campo: `body.notas.${i}.notaFinal`, mensagem: `Máximo ${escala} na ${classe}.ª classe.` }] : []));
    if (detalhes.length) throw new RegraViolada(`Há notas acima da escala da ${classe}.ª classe (0–${escala}).`, { codigo: 'ESCALA', detalhes });
    if (new Set(notas.map((n) => n.disciplina)).size !== notas.length) throw regra('Há disciplinas repetidas.');
  },

  /** As linhas (já pela ordem das classes e dos nomes) agrupadas por classe, com a escala de cada uma. */
  porClasse(linhas) {
    const porClasse = new Map();
    for (const r of linhas) {
      if (!porClasse.has(r.classe_codigo)) {
        porClasse.set(r.classe_codigo, {
          classe: r.classe_codigo, anoLectivo: r.ano_lectivo, escolaOrigem: r.escola_origem, escala: HistoricoEscolar.escala(r.classe_codigo), notas: [] });
      }
      porClasse.get(r.classe_codigo).notas.push({ disciplina: r.disciplina_id, nome: r.disciplina, sigla: r.sigla, notaFinal: r.nota_final });
    }
    return [...porClasse.values()];
  },
};
