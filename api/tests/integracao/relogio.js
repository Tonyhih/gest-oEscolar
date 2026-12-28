/**
 * Um relógio que se adianta à mão, para provar o que só acontece ao fim de horas, de dias ou na passagem do ano. O PGlite corre
 * dentro deste processo e vê as horas pelo mesmo Date: a base de dados e o servidor adiantam-se os dois. Cria-se antes do contexto,
 * para a base já nascer nessa hora.
 * @param {string} comeco o instante em que a história começa
 * @param {() => void} [aoAcertar] o que se faz depois de cada salto (por exemplo, renovar as sessões, que duram uma hora)
 */
export function criarRelogio(comeco, aoAcertar = () => {}) {
  const Verdadeiro = globalThis.Date;
  let avanco = 0;
  globalThis.Date = class Date extends Verdadeiro {
    constructor(...args) {
      if (args.length) super(...args);
      else super(Verdadeiro.now() + avanco);
    }
    static now() { return Verdadeiro.now() + avanco; }
  };
  // Num salto de mais de 24 dias, o PostgreSQL pede ao Node um alarme que não cabe, e ele avisa a cada consulta
  const avisar = process.emitWarning;
  process.emitWarning = (aviso, ...resto) => { if (resto[0] !== 'TimeoutOverflowWarning') avisar.call(process, aviso, ...resto); };
  const relogio = {
    /** Põe o relógio num instante, para a frente ou para trás. @param {string} instante */
    acertar(instante) {
      avanco = Verdadeiro.parse(instante) - Verdadeiro.now();
      aoAcertar();
    },
    passar({ dias = 0, horas = 0, minutos = 0 }) {
      avanco += ((dias * 24 + horas) * 60 + minutos) * 60000;
      aoAcertar();
    },
    parar() {
      globalThis.Date = Verdadeiro;
      process.emitWarning = avisar;
    },
  };
  relogio.acertar(comeco);
  return relogio;
}
