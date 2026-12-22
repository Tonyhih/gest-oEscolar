import { describe, it, expect } from 'vitest';
import { catalogoDocumentos as cat } from '../../src/aplicacao/documentos/catalogo.js';
import { CatalogoDocumentos, CICLO_PJSCHOOL, FORMULAS_CFC, FORMULA_CFC_OMISSAO } from '../../src/dominio/documentos/index.js';

// O catálogo dos documentos escolares (src/dados/catalogo-documentos-escolares.json): modelos do DE 479/18 e
// propostas do PJschool, e o que cada curso do catálogo dos planos curriculares (c001 a c048) usa.

describe('Catálogo dos documentos escolares', () => {
  it('tem os 22 modelos, com identificadores únicos', () => {
    const ids = cat.modelos.map((m) => m.id);
    expect(ids).toHaveLength(22);
    expect(new Set(ids).size).toBe(22);
    expect(cat.modelo('CERT_TECNICO_MEDIO')).toMatchObject({ tipo: 'certificado', alinea_art109: 'f)' });
    expect(cat.modelo('NAO_EXISTE')).toBeNull();
  });

  it('tem os 48 cursos com os códigos do catálogo dos planos (c001 a c048)', () => {
    const codigos = cat.cursos.map((c) => c.curso_id.toLowerCase());
    expect(codigos).toEqual(Array.from({ length: 48 }, (_, i) => `c${String(i + 1).padStart(3, '0')}`));
    expect(cat.curso('C001')).toBe(cat.curso('c001'));
    expect(cat.curso('c001').curso).toBe('Técnico de Contabilidade');
  });

  it('cada curso usa só modelos que existem e tem um certificado', () => {
    for (const c of cat.cursos) {
      expect(cat.modelosDoCurso(c.curso_id)).toHaveLength(c.modelos.length);
      expect(cat.certificadoDoCurso(c.curso_id), c.curso_id).not.toBeNull();
    }
  });

  it('diz o ciclo do certificado no PJschool de cada curso', () => {
    expect(cat.cicloDoCurso('c001')).toBe('ii_ciclo_tecnico');
    expect(cat.cicloDoCurso('c007')).toBe('i_ciclo_tecnico');
    expect(cat.cicloDoCurso('c036')).toBe('ii_ciclo_geral');
    expect(cat.cicloDoCurso('c040')).toBe('i_ciclo');
    expect(cat.cicloDoCurso('c041')).toBe('primario');
    expect(cat.cicloDoCurso('c048')).toBe('formacao_continua');
    expect(cat.cicloDoCurso('c999')).toBeNull();
    const ciclos = new Set(cat.cursos.map((c) => c.ciclo_documento));
    for (const ciclo of ciclos) expect(CICLO_PJSCHOOL[ciclo], ciclo).toBeTruthy();
  });

  it('diz quem dá o visto em cada ciclo (municipal ou provincial)', () => {
    expect(cat.vistoDoCiclo('primario')).toMatch(/Municipal/);
    expect(cat.vistoDoCiclo('i_ciclo')).toMatch(/Municipal/);
    expect(cat.vistoDoCiclo('ii_ciclo_geral')).toMatch(/Municipal/);
    expect(cat.vistoDoCiclo('i_ciclo_tecnico')).toMatch(/Municipal/);
    expect(cat.vistoDoCiclo('ii_ciclo_tecnico')).toMatch(/Provincial/);
    expect(cat.vistoDoCiclo('formacao_continua')).toBeNull();
  });

  it('tem as 8 decisões aceites e a fórmula oficial por omissão', () => {
    expect(cat.decisoes.map((d) => d.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(cat.decisoes[0].config.formula_cfc_tecnico.omissao).toBe('(2*PC+PAP)/3');
    expect(FORMULA_CFC_OMISSAO).toBe('2pc_pap');
    expect(Object.keys(FORMULAS_CFC)).toEqual(['2pc_pap', '4ma_pap_nec']);
  });

  it('os dados não mudam depois de lidos', () => {
    const c = CatalogoDocumentos.de({ versao: 'x', modelos: [{ id: 'A', tipo: 'certificado', aplica_a: [] }], cursos: [], decisoes: [], campos: [] });
    expect(() => { c.modelo('A').tipo = 'outro'; }).toThrow();
    expect(Object.isFrozen(cat.modelos)).toBe(true);
  });
});
