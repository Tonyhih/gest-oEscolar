-- O perfil «coordenador» deixa de ser usado: os cursos, os planos curriculares, as atribuições,
-- os horários, os estágios e o TFC ficam com a direcção pedagógica (director e subdirector pedagógico).
-- As contas de coordenador que existam ficam inactivas (não se apagam: a auditoria refere-as).
UPDATE utilizadores SET estado = 'inactivo' WHERE perfil = 'coordenador';
ALTER TABLE cursos DROP COLUMN coordenador_id;
