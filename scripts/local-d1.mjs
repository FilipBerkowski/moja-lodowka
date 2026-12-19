import { DatabaseSync } from "node:sqlite";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";

export async function createLocalD1(root, filename=":memory:") {
  const db = new DatabaseSync(filename);
  db.exec("PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY)");
  const migrationDir = resolve(root, "drizzle");
  for (const file of (await readdir(migrationDir)).filter((name) => name.endsWith(".sql")).sort()) {
    const sql = await readFile(resolve(migrationDir, file), "utf8");
    db.exec("BEGIN IMMEDIATE");
    try {
      if (!db.prepare("SELECT 1 FROM _migrations WHERE name=?").get(file)) {
        db.exec(sql);
        db.prepare("INSERT INTO _migrations VALUES (?)").run(file);
      }
      db.exec("COMMIT");
    } catch (e) { db.exec("ROLLBACK"); db.close(); throw e; }
  }
  return {
    prepare(sql) {
      let params = [];
      const statement = {
        bind(...values) { params = values; return statement; },
        async all() { return { results: db.prepare(sql).all(...params) }; },
        async first() { return db.prepare(sql).get(...params) || null; },
        run() {
          const result = db.prepare(sql).run(...params);
          return { success: true, meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid || 0) } };
        }
      };
      return statement;
    },
    async batch(stmts) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const results=stmts.map(s=>s.run());
        db.exec("COMMIT");
        return results;
      } catch (e) { db.exec("ROLLBACK"); throw e; }
    },
    close() { db.close(); }
  };
}
