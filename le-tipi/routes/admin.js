const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { getDb, saveDb } = require('../database');

function requireAdmin(req, res, next) {
  if (!req.session.user || !req.session.user.is_admin) return res.status(403).json({ error: 'Accès interdit' });
  next();
}

// ===== FAMILLES =====
router.get('/familles', requireAdmin, async (req, res) => {
  const db = await getDb();
  const result = db.exec("SELECT * FROM familles ORDER BY created_at DESC");
  const familles = result[0] ? result[0].values.map(r => {
    const f = {};
    result[0].columns.forEach((c, i) => f[c] = r[i]);
    // Get enfants
    const enfR = db.exec("SELECT * FROM enfants WHERE famille_id = ?", [f.id]);
    f.enfants = enfR[0] ? enfR[0].values.map(er => {
      const e = {};
      enfR[0].columns.forEach((c, i) => e[c] = er[i]);
      return e;
    }) : [];
    return f;
  }) : [];
  res.json(familles);
});

router.post('/familles', requireAdmin, async (req, res) => {
  const { nom, enfants } = req.body;
  const db = await getDb();
  const code = String(Math.floor(100000 + Math.random() * 900000));

  db.run("INSERT INTO familles (nom, code) VALUES (?, ?)", [nom, code]);
  const famIdResult = db.exec("SELECT last_insert_rowid()");
  const familleId = famIdResult[0].values[0][0];

  if (enfants && enfants.length > 0) {
    enfants.forEach(e => {
      db.run("INSERT INTO enfants (prenom, nom, age, famille_id) VALUES (?, ?, ?, ?)",
        [e.prenom, e.nom || nom, e.age || null, familleId]);
    });
  }
  saveDb();
  res.json({ success: true, code, id: familleId });
});

router.post('/familles/:id/enfants', requireAdmin, async (req, res) => {
  const { prenom, nom, age } = req.body;
  const db = await getDb();
  db.run("INSERT INTO enfants (prenom, nom, age, famille_id) VALUES (?, ?, ?, ?)",
    [prenom, nom, age || null, req.params.id]);
  saveDb();
  res.json({ success: true });
});

router.delete('/familles/:id', requireAdmin, async (req, res) => {
  const db = await getDb();
  db.run("DELETE FROM enfants WHERE famille_id = ?", [req.params.id]);
  db.run("DELETE FROM familles WHERE id = ?", [req.params.id]);
  saveDb();
  res.json({ success: true });
});

router.delete('/enfants/:id', requireAdmin, async (req, res) => {
  const db = await getDb();
  db.run("DELETE FROM enfants WHERE id = ?", [req.params.id]);
  saveDb();
  res.json({ success: true });
});

// ===== ANIMATEURS =====
router.get('/animateurs', requireAdmin, async (req, res) => {
  const db = await getDb();
  const result = db.exec("SELECT id, prenom, nom, email, code, besoin_validation, is_admin, avatar_color, created_at FROM animateurs ORDER BY created_at DESC");
  const anims = result[0] ? result[0].values.map(r => {
    const a = {};
    result[0].columns.forEach((c, i) => a[c] = r[i]);
    return a;
  }) : [];
  res.json(anims);
});

router.post('/animateurs', requireAdmin, async (req, res) => {
  const { prenom, nom, password, besoin_validation } = req.body;
  const db = await getDb();
  const email = `${prenom.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}.${nom.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}@tipi.latribudetorce.fr`;
  const hash = bcrypt.hashSync(password, 10);
  const colors = ['#6C5CE7', '#E17055', '#00B894', '#0984E3', '#FDCB6E', '#E84393', '#00CEC9', '#A29BFE'];
  const color = colors[Math.floor(Math.random() * colors.length)];
  const code = String(Math.floor(100000 + Math.random() * 900000));

  try {
    db.run("INSERT INTO animateurs (prenom, nom, email, password, code, besoin_validation, is_admin, avatar_color) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [prenom, nom, email, hash, code, besoin_validation ? 1 : 0, 0, color]);
    saveDb();
    res.json({ success: true, email, code });
  } catch (e) {
    res.status(400).json({ error: 'Cet animateur existe déjà' });
  }
});

router.delete('/animateurs/:id', requireAdmin, async (req, res) => {
  const db = await getDb();
  db.run("DELETE FROM animateurs WHERE id = ? AND is_admin = 0", [req.params.id]);
  saveDb();
  res.json({ success: true });
});

// ===== MODERATION =====
router.get('/publications/pending', requireAdmin, async (req, res) => {
  const db = await getDb();
  const result = db.exec(`
    SELECT p.*, a.prenom as anim_prenom, a.nom as anim_nom, a.avatar_color
    FROM publications p
    JOIN animateurs a ON p.animateur_id = a.id
    WHERE p.statut = 'en_attente'
    ORDER BY p.created_at DESC
  `);
  const pubs = result[0] ? result[0].values.map(r => {
    const p = {};
    result[0].columns.forEach((c, i) => p[c] = r[i]);
    const mediasR = db.exec("SELECT * FROM medias WHERE publication_id = ?", [p.id]);
    p.medias = mediasR[0] ? mediasR[0].values.map(mr => {
      const m = {};
      mediasR[0].columns.forEach((c, i) => m[c] = mr[i]);
      return m;
    }) : [];
    return p;
  }) : [];
  res.json(pubs);
});

router.post('/publications/:id/approve', requireAdmin, async (req, res) => {
  const db = await getDb();
  db.run("UPDATE publications SET statut = 'publie' WHERE id = ?", [req.params.id]);
  saveDb();
  res.json({ success: true });
});

router.post('/publications/:id/reject', requireAdmin, async (req, res) => {
  const db = await getDb();
  db.run("UPDATE publications SET statut = 'refuse' WHERE id = ?", [req.params.id]);
  saveDb();
  res.json({ success: true });
});

module.exports = router;
