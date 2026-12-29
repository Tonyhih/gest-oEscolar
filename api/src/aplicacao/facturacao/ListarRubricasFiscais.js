import { DadosFiscais, FiscalidadeRubrica } from '../../dominio/facturacao/index.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';

const campos = (f) => (f ? { tipoOperacao: f.tipoOperacao, tratamentoIva: f.tratamentoIva } : null);

/**
 * As rubricas em uso na escola do utilizador, com o tipo de operação e o IVA. As confirmadas trazem o imposto que a
 * linha da factura vai levar (naFactura; null enquanto a escola não indicar o regime de IVA); as outras, a sugestão.
 */
export class ListarRubricasFiscais extends CasoDeUsoFacturacao {
  async executar(u) {
    await this.exigirLigada(this.consultas, u.escolaId);
    const linha = await this.consultas.dadosFiscais(u.escolaId);
    const dados = linha && DadosFiscais.daLinha(linha);
    const regimeIva = dados?.regimeIva ?? null;
    const cabinda = await this.consultas.emCabinda(u.escolaId);
    const linhas = await this.consultas.rubricasEmUso(u.escolaId);
    return {
      regimeIva,
      rubricas: linhas.map((l) => {
        const f = FiscalidadeRubrica.daLinha(l);
        return {
          id: l.id, nome: l.nome, tipo: l.tipo, valor: Number(l.valor), classe: l.classe, anoLectivo: l.ano_lectivo,
          fiscalidade: campos(f),
          sugestao: f ? null : campos(FiscalidadeRubrica.sugerida(l.tipo, l.nome)),
          naFactura: f && dados ? f.impostoNo(dados.regimeIva, { regras: dados.regras, cabinda }) : null,
        };
      }),
    };
  }
}
