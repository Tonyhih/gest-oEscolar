import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { conflito, regra } from '../../dominio/partilhado/erros.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';
import { ObterDadosFiscais } from './ObterDadosFiscais.js';

/**
 * O director guarda a chave privada que a AGT deu à escola, ou troca-a. Cifra-se logo para o cofre e nunca mais se mostra.
 *
 * Trocar é o que se faz depois de gerar chaves novas no portal da AGT, que deixa de aceitar as antigas. Por isso o que estava
 * assinado e ainda não entrou num envio pára, para o enviador o assinar com a nova. O que já foi enviado fica como está. Se os
 * envios estavam parados porque a AGT não aceitava a chave, voltam a andar.
 *
 * Na auditoria fica só a impressão digital, que identifica a chave sem a revelar.
 */
export class GuardarChave extends CasoDeUsoFacturacao {
  /** @param {{ repositorio: any, relogio: any, cofre: any, lerChave: (texto: string) => any }} dependencias */
  constructor({ lerChave, ...resto }) {
    super(resto);
    this.lerChave = lerChave;
  }

  async executar(u, { chave: texto }) {
    await this.repositorio.emTransaccao(async (uow, eventos, { chaves, envios }) => {
      await this.exigirLigada(uow, u.escolaId);
      if (!this.cofre) throw regra('O PJschool ainda não está preparado para guardar chaves. Não a envie por outro meio: fale com a administração do PJschool.');
      // Bloqueados: duas pessoas a trocar a chave ao mesmo tempo passam uma de cada vez
      const dados = await uow.dadosFiscais(u.escolaId, { bloquear: true });
      if (!dados) throw regra('Grave primeiro os dados fiscais da escola: a chave é do NIF que lá está.');
      const { nif, ambiente } = dados;
      if (ambiente === 'simulado') throw regra('A facturação está em ensaio e não precisa da chave da AGT. Guarde-a quando a escola passar a facturar a sério.');

      const chave = this.lerChave(texto);
      const antiga = await chaves.emVigor(u.escolaId, { nif, ambiente });
      if (antiga?.impressao_digital === chave.impressaoDigital) throw conflito('Esta chave já está guardada.');
      if (antiga) await chaves.terminar(antiga.id, u.escolaId);
      const porAssinar = antiga ? await chaves.pararAssinadosCom(antiga.id, u.escolaId) : 0;
      await envios.terminarParagensDaChave(u.escolaId, { nif, ambiente });
      await chaves.guardar(u.escolaId, { nif, ambiente, publica: chave.publica, impressao_digital: chave.impressaoDigital,
        ...this.cofre.fechar(chave, { escolaId: u.escolaId, nif, ambiente }) }, u.id);
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'guardar_chave_fiscal',
        antes: antiga && { impressaoDigital: antiga.impressao_digital },
        depois: { impressaoDigital: chave.impressaoDigital, ambiente, ...(antiga ? { facturasPorAssinarDeNovo: porAssinar } : {}) } }));
    });
    return new ObterDadosFiscais(this).executar(u);
  }
}
