// Casos de uso do quadro de honra (Fase 3): raiz de composição do módulo. Cada pedido monta os seus sobre a
// ligação do pedido (req.bd), já no ContextoEscola do utilizador.
import { RepositorioQuadroHonra } from '../../repositorios/RepositorioQuadroHonra.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { lerImagemDataUrl } from '../../util/imagem.js';
import { listarTurmas } from '../turmas/index.js';
import { alunosPermitidos } from '../portal/partilhado.js';
import {
  QuadroHonraDaEscola, QuadroHonraDoPortal, EstadoQuadroEspecial, GuardarQuadroEspecial, GuardarFotografiaQuadro,
  ApagarFotografiaQuadro, FotografiaQuadro, PublicarQuadroEspecial, RetirarQuadroEspecial, QuadroEspecialDoPortal,
  FotografiaDoPortal,
} from './QuadroHonra.js';

export {
  QuadroHonraDaEscola, QuadroHonraDoPortal, EstadoQuadroEspecial, GuardarQuadroEspecial, GuardarFotografiaQuadro,
  ApagarFotografiaQuadro, FotografiaQuadro, PublicarQuadroEspecial, RetirarQuadroEspecial, QuadroEspecialDoPortal,
  FotografiaDoPortal,
};

/** Tamanho máximo de uma fotografia do quadro especial (já reduzida no navegador). */
export const MAX_FOTOGRAFIA = 70000;

/**
 * Lê uma fotografia enviada como «data:image/...;base64,...»: só JPEG, PNG ou WebP (confirmado pelos primeiros
 * bytes, não só pelo tipo declarado) e até MAX_FOTOGRAFIA bytes. Devolve { tipo, base64 }.
 */
export function lerFotografia(imagem) {
  return lerImagemDataUrl(imagem, MAX_FOTOGRAFIA, {
    tipo: 'A fotografia tem de ser uma imagem JPEG, PNG ou WebP.',
    grande: 'A fotografia é grande demais: reduza-a e tente de novo.',
    invalida: 'O ficheiro não é uma imagem válida.',
  });
}

/** As dependências dos casos de uso do quadro de honra, sobre a ligação do pedido. */
export function dependenciasQuadroHonra(ligacao) {
  return {
    repositorio: new RepositorioQuadroHonra(ligacao, ligacao.contexto),
    turmas: { listar: (u) => listarTurmas(ligacao, u, {}) },
    portal: { alunosPermitidos: (u) => alunosPermitidos(ligacao, u) },
    auditoria: { registar: (executor, u, r) => registar(executor ?? ligacao, u, r) },
    imagem: { lerFotografia },
  };
}

/** Os casos de uso do quadro de honra de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoQuadroHonra(ligacao) {
  const deps = dependenciasQuadroHonra(ligacao);
  return {
    get daEscola() { return new QuadroHonraDaEscola(deps); },
    get doPortal() { return new QuadroHonraDoPortal(deps); },
    get especial() { return new EstadoQuadroEspecial(deps); },
    get guardarEspecial() { return new GuardarQuadroEspecial(deps); },
    get guardarFotografia() { return new GuardarFotografiaQuadro(deps); },
    get apagarFotografia() { return new ApagarFotografiaQuadro(deps); },
    get fotografia() { return new FotografiaQuadro(deps); },
    get publicar() { return new PublicarQuadroEspecial(deps); },
    get retirar() { return new RetirarQuadroEspecial(deps); },
    get especialDoPortal() { return new QuadroEspecialDoPortal(deps); },
    get fotografiaDoPortal() { return new FotografiaDoPortal(deps); },
  };
}
