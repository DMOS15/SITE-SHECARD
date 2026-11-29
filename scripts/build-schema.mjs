// Regenera api/_lib/schema.js a partir de db/schema.sql.
import { readFileSync, writeFileSync } from 'node:fs';
const sql = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
writeFileSync(new URL('../api/_lib/schema.js', import.meta.url), `// Gerado a partir de db/schema.sql (npm run build:schema). Mantido em JS para entrar no pacote da função.
export const SCHEMA_SQL = ${JSON.stringify(sql)};

export function schemaStatements() {
  return SCHEMA_SQL.split(/;\\s*(?:\\r?\\n|$)/).map((s) => s.replace(/^\\s*--.*$/gm, '').trim()).filter(Boolean);
}
`);
console.log('schema.js atualizado');
