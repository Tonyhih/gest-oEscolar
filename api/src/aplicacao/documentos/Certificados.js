import { ErroAplicacao } from '../../middleware/erros.js';
import { Certificado, CertificadoFormacaoContinua, DocumentoEmitido } from '../../dominio/documentos/index.js';
import { CasoDeUsoDocumentos } from './CasoDeUsoDocumentos.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Prévia do certificado: junta as notas finais das classes do ciclo (do sistema e, para as classes feitas
 * noutro sítio, do histórico escolar), o curso, os componentes de formação e o estágio; as contas e o que
 * falta são do domínio (Certificado.previa).
 */
export class PreviaCertificado extends CasoDeUsoDocumentos {
  /** @param {object|null} [formacao]  na formação contínua, os módulos escritos pela secretaria */
  async executar(u, alunoId, ciclo, formacao = null) {
    const aluno = await this.obterAluno(u, alunoId);
    // Formação contínua: o PJschool não tem turmas destes cursos; os módulos vêm do formulário
    if (ciclo === CertificadoFormacaoContinua.CICLO) return CertificadoFormacaoContinua.previa({ aluno, formacao });
    const codigos = Certificado.classes(ciclo);
    const c = this.consultas;
    const porClasse = new Map((await c.matriculasDoCiclo(alunoId, codigos)).map((r) => [r.codigo, r]));

    // Disciplinas: as dos planos das classes do ciclo, pela ordem da última classe
    const ordem = new Map();
    const notas = new Map();
    const existe = new Set();
    for (const codigo of [...codigos].reverse()) {
      const r = porClasse.get(codigo);
      if (!r) continue;
      const res = await c.notasFinaisDaMatricula(r.matricula);
      const turma = await c.classeECursoDaTurma(r.turma_id);
      for (const d of await this.disciplinasDe(turma)) {
        if (!ordem.has(d.id)) ordem.set(d.id, d.nome);
        existe.add(`${d.id}|${codigo}`);
      }
      for (const n of res) {
        if (n.nota_final === null) continue;
        if (!ordem.has(n.id)) ordem.set(n.id, n.nome);
        existe.add(`${n.id}|${codigo}`);
        notas.set(`${n.id}|${codigo}`, n.nota_final);
      }
    }
    // Classes que não estão no sistema: notas do histórico escolar (anos anteriores ou outra escola)
    const doHistorico = new Map();
    for (const codigo of [...codigos].reverse()) {
      if (porClasse.has(codigo)) continue;
      const h = await this.historico.notasDaClasse(this.ligacao, alunoId, codigo);
      if (!h.notas.length) continue;
      doHistorico.set(codigo, h.ano);
      for (const n of h.notas) {
        if (!ordem.has(n.disciplina_id)) ordem.set(n.disciplina_id, n.nome);
        existe.add(`${n.disciplina_id}|${codigo}`);
        notas.set(`${n.disciplina_id}|${codigo}`, n.nota_final);
      }
    }

    // II Ciclo: curso (área ou especialidade) e componentes de formação
    const curso = !Certificado.temCurso(ciclo) ? null
      : ciclo === 'i_ciclo_tecnico' ? await c.cursoDoAluno(alunoId, codigos) : await c.cursoDoAluno(alunoId);
    const componentes = Certificado.temComponentes(ciclo)
      ? await c.componentesDisciplinas(u.escolaId, codigos, curso?.id ?? null) : new Map();
    const estagio = ciclo === 'ii_ciclo_tecnico' ? await c.estagioDoAluno(alunoId)
      : ciclo === 'i_ciclo_tecnico' ? await c.estagioDoAluno(alunoId, codigos) : null;
    // A fórmula da Classificação Final do Curso é da escola (Configuração › Dados da escola)
    const formula = ciclo === 'ii_ciclo_tecnico' ? (await this.dadosEscola(u)).formulaCfcTecnico ?? undefined : undefined;

    return Certificado.previa({ ciclo, aluno, porClasse, doHistorico, ordem, existe, notas, componentes, curso, estagio, formula });
  }
}

/**
 * Emite o certificado. Sem rascunho, exige tudo completo e atribui o número seguinte (N.º x/ano).
 * Modelo 2 (DE 479/18, decisões de 22/12/2026): o visto no canto superior esquerdo, a data de nascimento só se a
 * escola a quiser e, no técnico, a assinatura do Subdirector Pedagógico. Os certificados guardados antes não têm
 * `modelo` e reimprimem-se como foram emitidos.
 */
export class EmitirCertificado extends CasoDeUsoDocumentos {
  async executar(u, alunoId, { ciclo, livroRegisto, folhaRegisto, conferidoPor, rascunho, formacao = null }) {
    const p = await new PreviaCertificado(this).executar(u, alunoId, ciclo, formacao);
    if (!rascunho && !p.completo) {
      throw new ErroAplicacao('O certificado não pode ser emitido: faltam dados.', 422, 'CERTIFICADO_INCOMPLETO',
        [...p.emFalta, ...p.dadosEmFalta].map((m) => ({ campo: 'certificado', mensagem: m })));
    }
    const escola = await this.dadosEscola(u);
    const dataEmissao = this.cabecalho.hoje();
    const ano = DocumentoEmitido.anoDe(dataEmissao);
    const verificacao = rascunho ? { codigoVerificacao: null, enderecoVerificacao: null } : this.verificacaoNova();
    const id = await this.repositorio.emTransaccao(async (uow, eventos) => {
      let numero = null;
      if (!rascunho) {
        await uow.bloquearNumeracao(u.escolaId);
        numero = await uow.proximoNumero(u.escolaId, 'certificado', ano);
      }
      const dados = {
        ciclo, escola, aluno: p.aluno, classes: p.classes, curso: p.curso, componentes: p.componentes,
        disciplinas: p.disciplinas, mediaGeral: p.mediaGeral, tecnico: p.tecnico, anoConclusao: p.anoConclusao,
        livroRegisto: livroRegisto ?? null, folhaRegisto: folhaRegisto ?? null, conferidoPor: conferidoPor ?? null,
        dataEmissao, rascunho: Boolean(rascunho), numeroTexto: DocumentoEmitido.numeroTexto(numero, ano),
        modelo: 2, visto: { cargo: this.catalogo?.vistoDoCiclo(ciclo) ?? null, nome: escola.vistoNome ?? null },
        mostraNascimento: Boolean(escola.certificadoMostraNascimento),
        ...(p.formacao ? { formacao: p.formacao } : {}),
        ...verificacao,
      };
      const documento = await uow.inserirDocumento({
        escolaId: u.escolaId, tipo: 'certificado', ciclo, numero, ano, alunoId, rascunho: Boolean(rascunho), dados, emitidoPor: u.id,
        codigoVerificacao: verificacao.codigoVerificacao,
      });
      eventos.registar(new DadosAlterados(u, {
        entidade: 'aluno', entidadeId: alunoId, accao: rascunho ? 'rascunho_certificado' : 'emitir_certificado',
        depois: { documento, numero: dados.numeroTexto, ciclo },
      }));
      return documento;
    });
    return this.documento(u, id);
  }
}
