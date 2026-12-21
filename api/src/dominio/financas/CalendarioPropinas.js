const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const iso = (a, m, d) => `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

export const nomeDoMes = (m) => MESES[m - 1];

/**
 * Os meses de propina de um ano lectivo: o ano lectivo começa no mês do 1.º trimestre; os meses a partir
 * dele são do 1.º ano civil da designação (2026/2027 → 2026) e os outros do 2.º.
 */
export class CalendarioPropinas {
  /**
   * @param {string} designacao  '2026/2027'
   * @param {string|null} inicioPrimeiroTrimestre  data ISO (sem ela, Setembro)
   */
  constructor(designacao, inicioPrimeiroTrimestre) {
    const [anoInicio, anoFim] = designacao.split('/').map(Number);
    this.anoInicio = anoInicio;
    this.anoFim = anoFim;
    this.mesInicio = inicioPrimeiroTrimestre ? Number(String(inicioPrimeiroTrimestre).slice(5, 7)) : 9;
    Object.freeze(this);
  }

  anoDoMes(mes) { return mes >= this.mesInicio ? this.anoInicio : this.anoFim; }

  /**
   * Uma propina por mês da rubrica, com a descrição, o mês de referência e o vencimento.
   * @param {{ nome: string, meses: number[], dia_vencimento: number }} rubrica
   */
  propinas(rubrica) {
    return rubrica.meses.map((mes) => {
      const ano = this.anoDoMes(mes);
      return {
        descricao: `${rubrica.nome} – ${nomeDoMes(mes)} ${ano}`,
        mesReferencia: iso(ano, mes, 1),
        vencimento: iso(ano, mes, rubrica.dia_vencimento),
      };
    });
  }
}
