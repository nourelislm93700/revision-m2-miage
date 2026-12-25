import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { convertir, decouper, executerDialecte, type Dialecte } from '../src/moteurs/dialecte.ts'
import { remplir } from '../src/moteurs/jeux-sql.ts'

let SQL: SqlJsStatic
beforeAll(async () => void (SQL = await initSqlJs()))

const ouvrir = (jeu: string) => {
  const db: Database = new SQL.Database()
  remplir(db, jeu, 2027)
  return (code: string, d: Dialecte = 'snowflake') => executerDialecte(db, code, d).lignes
}

const fusion = `MERGE INTO CURATED.orders_curated tgt
USING (SELECT order_id, customer_id, product_id, order_date, quantity, channel, status FROM RAW.orders_stream WHERE METADATA$ACTION = 'INSERT') src
ON tgt.order_id = src.order_id
WHEN MATCHED THEN UPDATE SET customer_id = src.customer_id, tgt.status = src.status
WHEN NOT MATCHED THEN INSERT (order_id, customer_id, product_id, order_date, quantity, channel, status)
VALUES (src.order_id, src.customer_id, src.product_id, src.order_date, src.quantity, src.channel, src.status)`

describe('lecture du SQL', () => {
  it('sépare les instructions malgré les textes et les commentaires', () => {
    expect(decouper("SELECT ';' ; -- fin ; ici\nSELECT 2;;")).toHaveLength(2)
    expect(() => decouper("SELECT 'abc")).toThrow(/apostrophe/)
  })
  it('convertit comme les plateformes, pas comme SQLite', () => {
    expect(convertir('2026-11-05', 'DATE')).toBe('2026-11-05')
    for (const [v, t] of [['date_invalide', 'DATE'], ['2026-02-30', 'DATE'], ['12.5', 'INT'], ['', 'INT']]) expect(() => convertir(v, t)).toThrow(/Conversion/)
    expect(convertir('9.005', 'DECIMAL(10,2)')).toBeCloseTo(9.01, 1)
    const q = ouvrir('cinedata')
    expect(q("SELECT TRY_CAST('x' AS INT), TRY_CAST('2026-13-01' AS DATE), CAST('7' AS INT) / 2, '8'::INT, IF(1 > 2, 'a', 'b')", 'databricks')).toEqual([[null, null, 3.5, 8, 'b']])
    expect(() => q("SELECT CAST('x' AS INT)", 'databricks')).toThrow(/TRY_CAST/)
    expect(q("SELECT COUNT_IF(film IS NULL), COUNT(*) FROM cinedata_bronze", 'databricks')).toEqual([[1, 93]])
  })
})

describe('Snowflake simulé', () => {
  it('charge un CSV depuis un stage, et explique les oublis', () => {
    const q = ouvrir('miageshop-stage')
    q('CREATE FILE FORMAT brut TYPE = CSV; CREATE FILE FORMAT f TYPE = CSV SKIP_HEADER = 1;')
    expect(() => q('COPY INTO orders FROM @miage_stage/orders.csv FILE_FORMAT = (FORMAT_NAME = brut)')).toThrow(/SKIP_HEADER/)
    expect(() => q('COPY INTO customers FROM @miage_stage/customers.csv FILE_FORMAT = (FORMAT_NAME = f)')).toThrow(/ENCLOSED/)
    q(`CREATE OR REPLACE FILE FORMAT f TYPE = CSV FIELD_OPTIONALLY_ENCLOSED_BY = '"' SKIP_HEADER = 1;
       COPY INTO RAW.customers FROM @RAW.miage_stage/customers.csv FILE_FORMAT = (FORMAT_NAME = RAW.f)`)
    expect(q('SELECT COUNT(*) FROM customers')).toEqual([[7]])
  })
  it('un SELECT ne consomme pas le stream, un MERGE oui', () => {
    const q = ouvrir('miageshop-flux')
    expect(q("SELECT * FROM orders_stream WHERE METADATA$ACTION = 'INSERT'")).toHaveLength(3)
    expect(q('SELECT * FROM orders_stream')).toHaveLength(4)
    expect(q(fusion)).toEqual([[2, 1]])
    expect(q('SELECT * FROM orders_stream')).toHaveLength(0)
    expect(q('SELECT status FROM orders_curated WHERE order_id = 1002')).toEqual([['CANCELLED']])
    expect(q('SELECT COUNT(*) FROM orders_curated')).toEqual([[5]])
  })
  it('une Task ne part qu’après RESUME, et seulement s’il y a du nouveau', () => {
    const q = ouvrir('miageshop-flux')
    q(`CREATE TASK t WAREHOUSE = W WHEN SYSTEM$STREAM_HAS_DATA('MIAGE_SNOWFLAKE.RAW.ORDERS_STREAM') AS ${fusion}`)
    expect(q('SELECT COUNT(*) FROM orders_curated')).toEqual([[3]])
    q('ALTER TASK CURATED.t RESUME')
    expect(q('SELECT COUNT(*) FROM orders_curated')).toEqual([[5]])
    q("INSERT INTO orders VALUES (1200, 101, 203, '2026-09-22', 3, 'WEB', 'COMPLETED')")
    expect(q('SELECT COUNT(*) FROM orders_curated')).toEqual([[6]])
  })
  it('une Dynamic Table suit ses sources', () => {
    const q = ouvrir('miageshop')
    expect(() => q('CREATE DYNAMIC TABLE d WAREHOUSE = W AS SELECT 1')).toThrow(/TARGET_LAG/)
    q("CREATE OR REPLACE DYNAMIC TABLE CURATED.d TARGET_LAG = '5 minutes' WAREHOUSE = W AS SELECT channel, COUNT(*) AS n FROM orders GROUP BY channel")
    const avant = q("SELECT n FROM d WHERE channel = 'WEB'")[0][0] as number
    q("INSERT INTO orders VALUES (1200, 101, 203, '2026-09-22', 3, 'WEB', 'COMPLETED')")
    expect(q("SELECT n FROM d WHERE channel = 'WEB'")).toEqual([[avant + 1]])
  })
  it('refuse une source en double dans MERGE', () => {
    const q = ouvrir('miageshop-flux')
    q('CREATE TABLE s (id NUMBER, st VARCHAR); INSERT INTO s VALUES (1001, \'A\'), (1001, \'B\')')
    expect(() => q('MERGE INTO orders_curated t USING s ON t.order_id = s.id WHEN MATCHED THEN UPDATE SET status = s.st')).toThrow(/Dédoublonne/)
  })
  it('garde les objets et les droits', () => {
    const q = ouvrir('miageshop-compte')
    expect(() => q('GRANT USAGE ON WAREHOUSE w TO ROLE r')).toThrow(/n’existe pas/)
    q('CREATE ROLE r; GRANT USAGE ON SCHEMA MIAGE_SNOWFLAKE.CURATED TO ROLE r')
    expect(q("SELECT * FROM _etat WHERE objet = 'GRANT'")).toEqual([['GRANT', 'R', 'USAGE', 'SCHEMA CURATED']])
  })
})

describe('Databricks simulé', () => {
  it('Silver retire une ligne par anomalie et les trois doublons', () => {
    for (const [jeu, p] of [['cinedata-silver', 'cinedata'], ['concerts-silver', 'concerts']]) {
      const q = ouvrir(jeu)
      expect(q(`SELECT (SELECT COUNT(*) FROM ${p}_bronze), (SELECT COUNT(*) FROM ${p}_silver)`, 'databricks')).toEqual([[93, 81]])
    }
  })
  it('CREATE OR REPLACE peut relire la table remplacée', () => {
    const q = ouvrir('cinedata')
    q('CREATE OR REPLACE TABLE t AS SELECT 1 AS a; CREATE OR REPLACE TABLE t USING DELTA AS SELECT a + 1 AS a FROM t', 'databricks')
    expect(q('SELECT a FROM t', 'databricks')).toEqual([[2]])
  })
})
