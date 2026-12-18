import { DatabaseSync } from "node:sqlite";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";

export async function createLocalD1(root) {
  const db = new DatabaseSync(":memory:");
  const migrationDir = resolve(root, "drizzle");
  for (const file of (await readdir(migrationDir)).filter((name) => name.endsWith(".sql")).sort()) {
    db.exec(await readFile(resolve(migrationDir, file), "utf8"));
  }
  return {
    prepare(sql) {
      let params = [];
      const statement = {
        bind(...values) { params = values; return statement; },
        async all() { return { results: db.prepare(sql).all(...params) }; },
        async first() { return db.prepare(sql).get(...params) || null; },
        async run() {
          const result = db.prepare(sql).run(...params);
          return { success: true, meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid || 0) } };
        }
      };
      return statement;
    },
    async batch(stmts){return Promise.all(stmts.map(s=>s.run()))},
    close() { db.close(); }
  };
}
