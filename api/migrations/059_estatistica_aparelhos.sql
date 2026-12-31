-- Estatística anónima dos aparelhos: quantos aparelhos abriram o PJschool em cada dia, por browser e sistema
-- (só o nome e a versão principal), para saber até onde é preciso manter os browsers antigos.
-- Sem utilizador, sem escola, sem IP e sem user agent: só contadores. Cada aparelho envia uma vez por dia.
-- Não pertence a uma escola: só o papel da plataforma a vê (as entradas públicas também usam esse papel).
CREATE TABLE estatistica_aparelhos (
  dia            date NOT NULL,
  browser        text NOT NULL CHECK (browser IN ('Chrome', 'Edge', 'Samsung Internet', 'Opera', 'Firefox', 'Safari', 'Outro')),
  versao         text NOT NULL CHECK (versao ~ '^([0-9]{1,3}(\.[0-9]{1,2})?)?$'),
  sistema        text NOT NULL CHECK (sistema IN ('Android', 'iOS', 'Windows', 'macOS', 'ChromeOS', 'Linux', 'Outro')),
  versao_sistema text NOT NULL CHECK (versao_sistema ~ '^[0-9]{0,2}$'),
  movel          boolean NOT NULL,
  sem_gap_flex   boolean NOT NULL,
  com_polyfills  boolean NOT NULL,
  aparelhos      int NOT NULL DEFAULT 1 CHECK (aparelhos > 0),
  PRIMARY KEY (dia, browser, versao, sistema, versao_sistema, movel, sem_gap_flex, com_polyfills)
);
ALTER TABLE estatistica_aparelhos ENABLE ROW LEVEL SECURITY;
CREATE POLICY plataforma ON estatistica_aparelhos TO pjschool_plataforma USING (true) WITH CHECK (true);
