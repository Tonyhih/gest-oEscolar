import { regra } from '../partilhado/erros.js';
import { normalizarTelefone } from '../partilhado/telefone.js';

/**
 * Encarregado de educação (F1.2). Na mesma escola, o mesmo número de telemóvel é a mesma pessoa: um irmão
 * matriculado depois liga-se ao encarregado que já existe, e uma conta do portal vê todos os educandos.
 * Sem SQL nem HTTP: daLinha() e paraLinha() fazem a conversão para a tabela encarregados.
 */
export class Encarregado {
  #id;
  #escolaId;
  #nome;
  #telefone;
  #email;
  #documento;
  #profissao;
  #utilizadorId;

  /**
   * @param {{ id?: string|null, escolaId: string, nome: string, telefone?: string|null, email?: string,
   *           documento?: string, profissao?: string, utilizadorId?: string|null }} dados
   */
  constructor({ id = null, escolaId, nome, telefone, email, documento, profissao, utilizadorId = null }) {
    if (!escolaId) throw new TypeError('Um encarregado pertence a uma escola.');
    if (typeof nome !== 'string' || !nome.trim()) throw regra('O encarregado precisa de um nome.');
    this.#id = id;
    this.#escolaId = escolaId;
    this.#nome = nome;
    this.#telefone = telefone;
    this.#email = email;
    this.#documento = documento;
    this.#profissao = profissao;
    this.#utilizadorId = utilizadorId;
    Object.freeze(this);
  }

  /** Um encarregado novo, ainda por gravar (o telemóvel é opcional). */
  static novo(escolaId, dados) {
    return new Encarregado({ ...dados, escolaId, id: null, utilizadorId: null });
  }

  static daLinha(linha) {
    return new Encarregado({
      id: linha.id, escolaId: linha.escola_id, nome: linha.nome, telefone: linha.telefone, email: linha.email ?? undefined,
      documento: linha.documento ?? undefined, profissao: linha.profissao ?? undefined, utilizadorId: linha.utilizador_id ?? null,
    });
  }

  /** Para o INSERT: as colunas que têm valor (a normalização do telemóvel é feita pela base de dados). */
  paraLinha() {
    const linha = {
      escola_id: this.#escolaId, nome: this.#nome, telefone: this.#telefone,
      email: this.#email, documento: this.#documento, profissao: this.#profissao,
    };
    return Object.fromEntries(Object.entries(linha).filter(([, v]) => v !== undefined));
  }

  get id() { return this.#id; }
  get nome() { return this.#nome; }
  get telefone() { return this.#telefone ?? null; }
  /** O telemóvel só com dígitos e o indicativo do país, ou null se não tiver. */
  get telefoneNormalizado() { return normalizarTelefone(this.#telefone) || null; }
  get temConta() { return Boolean(this.#utilizadorId); }

  /** A mesma pessoa: o mesmo telemóvel na mesma escola. Sem telemóvel, nunca se sabe. */
  mesmaPessoa(outro) {
    return outro instanceof Encarregado && this.#escolaId === outro.#escolaId
      && this.telefoneNormalizado !== null && this.telefoneNormalizado === outro.telefoneNormalizado;
  }
}
