const fs = require('node:fs/promises');
const path = require('node:path');
const pool = require('../src/config/database');

const migrationsDirectory = path.resolve(__dirname, '../migrations');

async function getMigrationFiles() {
  const entries = await fs.readdir(migrationsDirectory);
  return entries.filter((entry) => entry.endsWith('.sql')).sort();
}

async function checkDatabase() {
  await pool.query('SELECT 1');
  console.log('Database connection successful.');
}

async function showMigrationStatus() {
  const files = await getMigrationFiles();
  const { rows: trackingTable } = await pool.query(
    "SELECT to_regclass('public.schema_migrations') AS table_name"
  );
  const applied = new Set();

  if (trackingTable[0].table_name) {
    const { rows } = await pool.query('SELECT filename FROM schema_migrations');
    for (const row of rows) applied.add(row.filename);
  }

  if (files.length === 0) {
    console.log('No SQL migrations found.');
    return;
  }

  for (const file of files) {
    console.log(`${applied.has(file) ? 'applied' : 'pending'} ${file}`);
  }
}

async function runMigrations() {
  const files = await getMigrationFiles();
  const client = await pool.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    for (const file of files) {
      await client.query('BEGIN');
      try {
        const { rows } = await client.query(
          'SELECT filename FROM schema_migrations WHERE filename = $1',
          [file]
        );
        if (rows.length) {
          await client.query('COMMIT');
          console.log(`Already applied ${file}`);
          continue;
        }

        const sql = await fs.readFile(path.join(migrationsDirectory, file), 'utf8');
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (filename) VALUES ($1)',
          [file]
        );
        await client.query('COMMIT');
        console.log(`Applied ${file}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`Migration failed (${file}): ${error.message}`, { cause: error });
      }
    }

    if (files.length === 0) console.log('No SQL migrations found.');
  } finally {
    client.release();
  }
}

async function main() {
  const command = process.argv[2];
  if (command === 'check') return checkDatabase();
  if (command === 'status') return showMigrationStatus();
  if (command === 'migrate') return runMigrations();
  throw new Error('Use one of: check, status, migrate.');
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
