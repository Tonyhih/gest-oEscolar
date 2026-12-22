-- Documentos escolares (DE 479/18 e as decisões de 22/12/2026): o que cada escola configura para os certificados.
-- 1) Nome de quem dá o visto (Director(a)/Secretário(a) Municipal ou Provincial), impresso no canto superior
--    esquerdo do certificado. Vazio: o certificado deixa a linha para o nome.
-- 2) Fórmula da Classificação Final do Curso no técnico médio: por omissão a do modelo oficial, (2 × PC + PAP) / 3;
--    a alternativa é (4 × MA + PAP + NEC) / 6, com a nota do estágio.
-- 3) Os modelos oficiais não têm a data de nascimento nem a nacionalidade: saem do certificado, e a escola pode
--    voltar a pô-las.
-- Os certificados já emitidos não mudam: cada um guarda o que foi impresso (documentos.dados).
ALTER TABLE escolas
  ADD COLUMN visto_nome text CHECK (visto_nome IS NULL OR length(visto_nome) BETWEEN 3 AND 120),
  ADD COLUMN formula_cfc_tecnico text NOT NULL DEFAULT '2pc_pap' CHECK (formula_cfc_tecnico IN ('2pc_pap', '4ma_pap_nec')),
  ADD COLUMN certificado_mostra_nascimento boolean NOT NULL DEFAULT false;

-- 4) Entidade que passou o B.I. («passado pelo …»). Vazio: «Arquivo de Identificação», como até agora.
ALTER TABLE alunos
  ADD COLUMN documento_emissao_entidade text CHECK (documento_emissao_entidade IS NULL OR length(documento_emissao_entidade) BETWEEN 3 AND 120);
