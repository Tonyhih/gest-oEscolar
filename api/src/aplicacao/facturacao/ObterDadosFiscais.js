import { camel } from '../../util/sql.js';
import { DadosFiscais, Estabelecimento } from '../../dominio/facturacao/index.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';

/**
 * Os dados fiscais da escola do utilizador (null se ainda não os gravou), os estabelecimentos, o que falta para facturar e,
 * se já houve alguma, o resultado da última verificação das facturas. Fora do ensaio, também a chave da AGT: se já há uma
 * (nunca a própria chave) e se o servidor está pronto para guardar outra.
 */
export class ObterDadosFiscais extends CasoDeUsoFacturacao {
  async executar(u) {
    await this.exigirLigada(this.consultas, u.escolaId);
    const dados = await this.consultas.dadosFiscais(u.escolaId);
    const estabelecimentos = await this.consultas.estabelecimentos(u.escolaId);
    const comChave = dados && dados.ambiente !== 'simulado';
    const chave = comChave ? await this.consultas.chaveEmVigor(u.escolaId, dados) : null;
    const verificacao = await this.consultas.ultimaVerificacao(u.escolaId);
    return {
      dados: camel(dados),
      estabelecimentos: camel(estabelecimentos),
      emFalta: DadosFiscais.emFalta(dados && DadosFiscais.daLinha(dados), estabelecimentos.map((e) => Estabelecimento.daLinha(e)),
        await this.consultas.rubricasPorConfirmar(u.escolaId), Boolean(comChave && !chave)),
      ...(comChave ? { chave: { podeGuardar: Boolean(this.cofre), emVigor: camel(chave) } } : {}),
      ...(verificacao ? { verificacao: camel(verificacao) } : {}),
    };
  }
}
