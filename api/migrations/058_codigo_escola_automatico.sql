-- Código da escola gerado ao criar: a sigla da província e o número seguinte dessa província (HLA-01, HLA-02…).
-- Um contador por sigla. O INSERT … ON CONFLICT DO UPDATE bloqueia a linha da sigla até ao fim da transacção,
-- por isso duas escolas criadas ao mesmo tempo na mesma província recebem números diferentes. O UNIQUE de
-- escolas.codigo continua a ser a última barreira.
CREATE TABLE codigos_escola_provincia (
  sigla          text PRIMARY KEY CHECK (sigla ~ '^[A-Z]{3}$'),
  ultimo         int NOT NULL CHECK (ultimo > 0),
  actualizado_em timestamptz NOT NULL DEFAULT now()
);
-- Não pertence a uma escola: só o papel da plataforma a vê
ALTER TABLE codigos_escola_provincia ENABLE ROW LEVEL SECURITY;
CREATE POLICY plataforma ON codigos_escola_provincia TO pjschool_plataforma USING (true) WITH CHECK (true);
