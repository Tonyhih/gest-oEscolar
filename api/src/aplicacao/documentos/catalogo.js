// O catálogo dos documentos escolares (modelos do DE 479/18 e propostas do PJschool), lido uma vez do JSON que
// está no repositório. Os casos de uso recebem-no pelas dependências; o domínio só vê os dados já lidos.
import dados from '../../dados/catalogo-documentos-escolares.json' with { type: 'json' };
import { CatalogoDocumentos } from '../../dominio/documentos/index.js';

export const catalogoDocumentos = CatalogoDocumentos.de(dados);
