// Código de verificação dos documentos emitidos (decisão 7 de 22/12/2026; DP 227/25, art. 8.º, n.º 3): doze letras
// e algarismos, em três grupos (ABCD-EFGH-JKLM), impressos no documento com um código QR que abre a página pública
// de verificação do PJschool. Sem as letras e os algarismos que se confundem (0/O, 1/I/L). Quando a Plataforma
// Nacional de Certificação existir, o código dela substitui este.

const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 31 símbolos: sem I, L, O, 0 e 1
const FORMATO = /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/;

export class CodigoVerificacao {
  /**
   * Um código novo a partir de bytes aleatórios (crypto.randomBytes, injectado: o domínio não sorteia).
   * Bytes de 248 a 255 descartam-se para os 31 símbolos ficarem com a mesma probabilidade.
   * @param {(n: number) => Uint8Array} aleatorio
   */
  static gerar(aleatorio) {
    let simbolos = '';
    while (simbolos.length < 12) {
      for (const b of aleatorio(16)) {
        if (b >= 248) continue;
        simbolos += ALFABETO[b % ALFABETO.length];
        if (simbolos.length === 12) break;
      }
    }
    return `${simbolos.slice(0, 4)}-${simbolos.slice(4, 8)}-${simbolos.slice(8)}`;
  }

  /** O que alguém escreveu (minúsculas, espaços, sem traços) no formato guardado, ou null se não pode ser um código. */
  static normalizar(texto) {
    const limpo = String(texto ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (limpo.length !== 12) return null;
    const codigo = `${limpo.slice(0, 4)}-${limpo.slice(4, 8)}-${limpo.slice(8)}`;
    return FORMATO.test(codigo) ? codigo : null;
  }

  static valido(codigo) { return FORMATO.test(String(codigo ?? '')); }
}
