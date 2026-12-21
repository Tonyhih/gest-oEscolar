import { camel } from '../../util/sql.js';
import { naoEncontrado, proibido } from '../../middleware/erros.js';
import { DocumentoEmitido } from '../../dominio/documentos/index.js';
import { CasoDeUsoDocumentos } from './CasoDeUsoDocumentos.js';

export class ObterDocumento extends CasoDeUsoDocumentos {
  executar(u, id) { return this.documento(u, id); }
}

/** Os certificados e declarações emitidos para um aluno, do mais recente para o mais antigo. */
export class ListarDocumentos extends CasoDeUsoDocumentos {
  async executar(u, alunoId) {
    await this.obterAluno(u, alunoId);
    return camel(await this.consultas.documentosDoAluno(alunoId, u.escolaId));
  }
}

/** Reimprime o documento exactamente como foi emitido (a partir dos dados guardados): { nome, pdf }. */
export class DocumentoPdf extends CasoDeUsoDocumentos {
  async executar(u, id) {
    const d = await this.consultas.dadosDoDocumento(id, u.escolaId);
    if (!d) throw naoEncontrado('Documento');
    if (u.perfil === 'professor') throw proibido();
    const nome = DocumentoEmitido.nomeFicheiro(d.tipo, d.dados.numeroTexto);
    return { nome, pdf: await (d.tipo === 'certificado' ? this.pdf.certificado(d.dados) : this.pdf.declaracao(d.dados)) };
  }
}
