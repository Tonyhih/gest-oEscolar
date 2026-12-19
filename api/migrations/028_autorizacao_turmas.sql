-- O director autoriza (ou não) cada subdirector a criar turmas. Ligado por omissão: as escolas que já
-- trabalham assim continuam como estão.
ALTER TABLE escolas
  ADD COLUMN subpedagogico_cria_turmas boolean NOT NULL DEFAULT true,
  ADD COLUMN subadministrativo_cria_turmas boolean NOT NULL DEFAULT true;
