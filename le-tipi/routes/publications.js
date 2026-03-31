const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const { getDb, saveDb } = require('../database');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const isVideo = file.mimetype.startsWith('video/');
    cb(null, path.join(__dirname, '..', 'public', 'uploads', isVideo ? 'videos' : 'photos'));
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/')) cb(null, true);
    else cb(new Error('Seuls les images et vidéos sont acceptés'));
  }
});

function requireAuth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: 'Non authentifié' });
  next();
}

function queryRows(db, sql, params) {
  const result = db.exec(sql, params || []);
  if (!result[0]) return [];
  return result[0].values.map(r => {
    const o = {};
    result[0].columns.forEach((c, i) => o[c] = r[i]);
    return o;
  });
}

// Get all published posts, optionally filtered by enfant_id
router.get('/', async (req, res) => {
  const db = await getDb();
  const enfantId = req.query.enfant_id;

  let sql;
  let params = [];
  if (enfantId) {
    sql = `
      SELECT DISTINCT p.*, a.prenom as anim_prenom, a.nom as anim_nom, a.avatar_color
      FROM publications p
      JOIN animateurs a ON p.animateur_id = a.id
      JOIN publication_enfants pe ON pe.publication_id = p.id
      WHERE p.statut = 'publie' AND pe.enfant_id = ?
      ORDER BY p.created_at DESC
    `;
    params = [enfantId];
  } else {
    sql = `
      SELECT p.*, a.prenom as anim_prenom, a.nom as anim_nom, a.avatar_color
      FROM publications p
      JOIN animateurs a ON p.animateur_id = a.id
      WHERE p.statut = 'publie'
      ORDER BY p.created_at DESC
    `;
  }

  const pubs = queryRows(db, sql, params).map(p => {
    p.medias = queryRows(db, "SELECT * FROM medias WHERE publication_id = ?", [p.id]);
    p.commentaires = queryRows(db, "SELECT * FROM commentaires WHERE publication_id = ? ORDER BY created_at ASC", [p.id]);

    const reactR = db.exec("SELECT emoji, COUNT(*) as count FROM reactions WHERE publication_id = ? GROUP BY emoji", [p.id]);
    p.reactions = reactR[0] ? reactR[0].values.map(rr => ({ emoji: rr[0], count: rr[1] })) : [];

    if (req.session.user) {
      const ur = db.exec("SELECT emoji FROM reactions WHERE publication_id = ? AND auteur_type = ? AND auteur_id = ?",
        [p.id, req.session.user.type, req.session.user.id]);
      p.user_reactions = ur[0] ? ur[0].values.map(r => r[0]) : [];
    } else {
      p.user_reactions = [];
    }

    // Get tagged enfants
    p.enfants_tags = queryRows(db, `
      SELECT e.id, e.prenom, e.nom FROM enfants e
      JOIN publication_enfants pe ON pe.enfant_id = e.id
      WHERE pe.publication_id = ?
    `, [p.id]);

    return p;
  });
  res.json(pubs);
});

// Get all enfants (for the sidebar and tag picker)
// Familles see only their own children, animateurs/admins see all
router.get('/enfants', requireAuth, async (req, res) => {
  const db = await getDb();
  const user = req.session.user;

  let enfants;
  if (user.type === 'famille') {
    enfants = queryRows(db, "SELECT e.*, f.nom as famille_nom FROM enfants e JOIN familles f ON e.famille_id = f.id WHERE e.famille_id = ?", [user.id]);
  } else {
    enfants = queryRows(db, "SELECT e.*, f.nom as famille_nom FROM enfants e JOIN familles f ON e.famille_id = f.id ORDER BY e.prenom");
  }
  res.json(enfants);
});

// Create publication
router.post('/', requireAuth, upload.array('medias', 10), async (req, res) => {
  if (req.session.user.type === 'famille') {
    return res.status(403).json({ error: 'Seuls les animateurs peuvent publier' });
  }
  const { titre, contenu, enfants_ids } = req.body;
  const db = await getDb();
  const user = req.session.user;

  const statut = (user.is_admin || !user.besoin_validation) ? 'publie' : 'en_attente';

  db.run("INSERT INTO publications (titre, contenu, animateur_id, statut) VALUES (?, ?, ?, ?)",
    [titre, contenu, user.id, statut]);
  const pubId = queryRows(db, "SELECT last_insert_rowid() as id")[0].id;

  // Medias
  if (req.files && req.files.length > 0) {
    req.files.forEach(f => {
      const type = f.mimetype.startsWith('video/') ? 'video' : 'photo';
      const subdir = type === 'video' ? 'videos' : 'photos';
      db.run("INSERT INTO medias (publication_id, type, filename) VALUES (?, ?, ?)",
        [pubId, type, `/uploads/${subdir}/${f.filename}`]);
    });
  }

  // Tag enfants
  if (enfants_ids) {
    let ids;
    try { ids = JSON.parse(enfants_ids); } catch { ids = []; }
    ids.forEach(eid => {
      try {
        db.run("INSERT INTO publication_enfants (publication_id, enfant_id) VALUES (?, ?)", [pubId, eid]);
      } catch(e) {}
    });
  }

  saveDb();
  res.json({ success: true, statut });
});

// Add comment
router.post('/:id/commentaires', requireAuth, async (req, res) => {
  const { contenu } = req.body;
  const db = await getDb();
  const user = req.session.user;
  const nom = user.type === 'famille' ? `Famille ${user.nom}` : `${user.prenom} ${user.nom}`;
  db.run("INSERT INTO commentaires (publication_id, auteur_nom, auteur_type, auteur_id, contenu) VALUES (?, ?, ?, ?, ?)",
    [req.params.id, nom, user.type, user.id, contenu]);
  saveDb();
  res.json({ success: true });
});

// Toggle reaction
router.post('/:id/reactions', requireAuth, async (req, res) => {
  const { emoji } = req.body;
  const db = await getDb();
  const user = req.session.user;
  const existing = queryRows(db, "SELECT id FROM reactions WHERE publication_id = ? AND auteur_type = ? AND auteur_id = ? AND emoji = ?",
    [req.params.id, user.type, user.id, emoji]);
  if (existing.length > 0) {
    db.run("DELETE FROM reactions WHERE publication_id = ? AND auteur_type = ? AND auteur_id = ? AND emoji = ?",
      [req.params.id, user.type, user.id, emoji]);
  } else {
    db.run("INSERT INTO reactions (publication_id, auteur_type, auteur_id, emoji) VALUES (?, ?, ?, ?)",
      [req.params.id, user.type, user.id, emoji]);
  }
  saveDb();
  res.json({ success: true });
});

// Delete publication
router.delete('/:id', requireAuth, async (req, res) => {
  if (!req.session.user.is_admin) return res.status(403).json({ error: 'Accès interdit' });
  const db = await getDb();
  db.run("DELETE FROM publication_enfants WHERE publication_id = ?", [req.params.id]);
  db.run("DELETE FROM commentaires WHERE publication_id = ?", [req.params.id]);
  db.run("DELETE FROM reactions WHERE publication_id = ?", [req.params.id]);
  db.run("DELETE FROM medias WHERE publication_id = ?", [req.params.id]);
  db.run("DELETE FROM publications WHERE id = ?", [req.params.id]);
  saveDb();
  res.json({ success: true });
});

module.exports = router;
