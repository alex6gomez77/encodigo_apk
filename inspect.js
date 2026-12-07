const Database = require('better-sqlite3');
const db = new Database('assets/database.db');
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name);
console.log(JSON.stringify(tables, null, 2));
// search for tables containing component-ish names
for (const t of tables) {
  if (/semi|juego|compon|elem|desglos/i.test(t)) console.log('MATCH:', t);
}
// print schema for recursos
console.log(db.prepare("SELECT sql FROM sqlite_master WHERE name='recursos'").get().sql);
db.close();
