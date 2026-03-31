const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'data', 'blog.db');

let db = null;

async function getDb() {
  if (db) return db;

  const SQL = await initSqlJs();
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  // Create tables
  db.run(`
    CREATE TABLE IF NOT EXISTS familles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nom TEXT NOT NULL,
      code TEXT UNIQUE NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS enfants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      prenom TEXT NOT NULL,
      nom TEXT NOT NULL,
      age INTEGER,
      famille_id INTEGER NOT NULL,
      FOREIGN KEY (famille_id) REFERENCES familles(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS animateurs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      prenom TEXT NOT NULL,
      nom TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      code TEXT UNIQUE,
      besoin_validation INTEGER DEFAULT 1,
      is_admin INTEGER DEFAULT 0,
      avatar_color TEXT DEFAULT '#6C5CE7',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Migration: add code column if missing
  try {
    db.exec("SELECT code FROM animateurs LIMIT 1");
  } catch(e) {
    db.run("ALTER TABLE animateurs ADD COLUMN code TEXT UNIQUE");
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS publications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      titre TEXT NOT NULL,
      contenu TEXT NOT NULL,
      animateur_id INTEGER NOT NULL,
      statut TEXT DEFAULT 'en_attente',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (animateur_id) REFERENCES animateurs(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS medias (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      publication_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      filename TEXT NOT NULL,
      FOREIGN KEY (publication_id) REFERENCES publications(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS commentaires (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      publication_id INTEGER NOT NULL,
      auteur_nom TEXT NOT NULL,
      auteur_type TEXT NOT NULL,
      auteur_id INTEGER NOT NULL,
      contenu TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (publication_id) REFERENCES publications(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS reactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      publication_id INTEGER NOT NULL,
      auteur_type TEXT NOT NULL,
      auteur_id INTEGER NOT NULL,
      emoji TEXT NOT NULL,
      UNIQUE(publication_id, auteur_type, auteur_id, emoji),
      FOREIGN KEY (publication_id) REFERENCES publications(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS publication_enfants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      publication_id INTEGER NOT NULL,
      enfant_id INTEGER NOT NULL,
      UNIQUE(publication_id, enfant_id),
      FOREIGN KEY (publication_id) REFERENCES publications(id),
      FOREIGN KEY (enfant_id) REFERENCES enfants(id)
    )
  `);

  saveDb();
  return db;
}

function saveDb() {
  if (!db) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(DB_PATH, buffer);
}

module.exports = { getDb, saveDb };
