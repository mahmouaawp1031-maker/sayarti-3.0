require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env') });
const { runMigrations, resolveDbPath, closeDb } = require('./connection');

runMigrations();
console.log(`[Sayarti 3.0] Database migrations applied successfully at ${resolveDbPath()}`);
closeDb();
