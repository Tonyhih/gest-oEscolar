import { CasoDeUsoFinancas } from './CasoDeUsoFinancas.js';
import { Dinheiro } from '../../dominio/financas/index.js';
import { regra } from '../../middleware/erros.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** Cobra um emolumento (declaração, certificado…) ou outra rubrica a um aluno. */
export class CriarCobranca extends CasoDeUsoFinancas {
  async executar(u, { alunoId, rubrica, descricao, vencimento }) {
    await this.repositorio.aluno(alunoId);
    const r = await this.repositorio.rubrica(rubrica);
    if (r.tipo === 'propina') throw regra('As propinas geram-se no preçário (Gerar propinas).');
    if (!r.activa) throw regra('A rubrica está inactiva.');
    const criada = await this.repositorio.inserirCobranca({
      alunoId, matriculaId: await this.repositorio.matriculaActivaDoAluno(alunoId), rubricaId: r.id,
      descricao: descricao ?? r.nome, valor: Dinheiro.kwanzas(r.valor), vencimento: vencimento ?? this.relogio.hoje(), utilizadorId: u.id,
    });
    await this.repositorio.publicar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: alunoId, accao: 'criar_cobranca',
      depois: { cobranca: criada.id, rubrica: r.nome } }));
    return criada;
  }
}
