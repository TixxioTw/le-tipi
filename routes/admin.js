const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { getDb, saveDb, q } = require('../database');

function reqAdmin(req, res, next) {
  if (!req.session.user || !req.session.user.is_admin) return res.status(403).json({ error: 'Accès interdit' });
  next();
}

// ===== FAMILLES =====
router.get('/familles', reqAdmin, async (req, res) => {
  await getDb();
  const familles = q("SELECT * FROM familles ORDER BY created_at DESC");
  familles.forEach(f => { f.enfants = q("SELECT * FROM enfants WHERE famille_id = ?", [f.id]); });
  res.json(familles);
});

router.post('/familles', reqAdmin, async (req, res) => {
  const { nom, enfants } = req.body;
  const db = await getDb();
  const code = String(Math.floor(100000 + Math.random() * 900000));
  db.run("INSERT INTO familles (nom, code) VALUES (?, ?)", [nom, code]);
  const fid = q("SELECT last_insert_rowid() as id")[0].id;
  (enfants || []).forEach(e => {
    if (e.prenom) db.run("INSERT INTO enfants (prenom, nom, age, famille_id) VALUES (?,?,?,?)", [e.prenom, e.nom || nom, e.age || null, fid]);
  });
  saveDb();
  res.json({ success: true, code, id: fid });
});

router.post('/familles/:id/enfants', reqAdmin, async (req, res) => {
  const { prenom, nom, age } = req.body;
  const db = await getDb();
  db.run("INSERT INTO enfants (prenom, nom, age, famille_id) VALUES (?,?,?,?)", [prenom, nom || '', age || null, req.params.id]);
  saveDb(); res.json({ success: true });
});

router.delete('/familles/:id', reqAdmin, async (req, res) => {
  const db = await getDb();
  db.run("DELETE FROM enfants WHERE famille_id = ?", [req.params.id]);
  db.run("DELETE FROM familles WHERE id = ?", [req.params.id]);
  saveDb(); res.json({ success: true });
});

router.delete('/enfants/:id', reqAdmin, async (req, res) => {
  const db = await getDb();
  db.run("DELETE FROM enfants WHERE id = ?", [req.params.id]);
  saveDb(); res.json({ success: true });
});

// ===== ANIMATEURS =====
router.get('/animateurs', reqAdmin, async (req, res) => {
  await getDb();
  res.json(q("SELECT id, prenom, nom, identifiant, code, code_actif, besoin_validation, is_admin, avatar_color, created_at FROM animateurs ORDER BY created_at DESC"));
});

router.post('/animateurs', reqAdmin, async (req, res) => {
  const { prenom, nom, password, besoin_validation, is_admin } = req.body;
  const db = await getDb();
  const id_clean = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '');
  const identifiant = `${id_clean(prenom)}.${id_clean(nom)}`;
  const hash = bcrypt.hashSync(password, 10);
  const colors = ['#E17055','#6C5CE7','#00B894','#0984E3','#FDCB6E','#E84393','#00CEC9','#A29BFE'];
  const color = colors[Math.floor(Math.random() * colors.length)];
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const isAdm = is_admin ? 1 : 0;
  // admins have code_actif=0 by default, animateurs=1
  const codeActif = isAdm ? 0 : 1;
  const validation = isAdm ? 0 : (besoin_validation ? 1 : 0);

  try {
    db.run("INSERT INTO animateurs (prenom,nom,identifiant,password,code,code_actif,besoin_validation,is_admin,avatar_color) VALUES (?,?,?,?,?,?,?,?,?)",
      [prenom, nom, identifiant, hash, code, codeActif, validation, isAdm, color]);
    saveDb();
    res.json({ success: true, identifiant, code });
  } catch(e) {
    res.status(400).json({ error: 'Ce membre existe déjà' });
  }
});

// Toggle validation
router.patch('/animateurs/:id/validation', reqAdmin, async (req, res) => {
  const db = await getDb();
  const current = q("SELECT besoin_validation FROM animateurs WHERE id = ?", [req.params.id]);
  if (current.length === 0) return res.status(404).json({ error: 'Introuvable' });
  const newVal = current[0].besoin_validation ? 0 : 1;
  db.run("UPDATE animateurs SET besoin_validation = ? WHERE id = ?", [newVal, req.params.id]);
  saveDb(); res.json({ success: true, besoin_validation: newVal });
});

// Toggle code_actif (admins only for themselves or others)
router.patch('/animateurs/:id/code', reqAdmin, async (req, res) => {
  const db = await getDb();
  const current = q("SELECT code_actif FROM animateurs WHERE id = ?", [req.params.id]);
  if (current.length === 0) return res.status(404).json({ error: 'Introuvable' });
  const newVal = current[0].code_actif ? 0 : 1;
  db.run("UPDATE animateurs SET code_actif = ? WHERE id = ?", [newVal, req.params.id]);
  saveDb(); res.json({ success: true, code_actif: newVal });
});

router.delete('/animateurs/:id', reqAdmin, async (req, res) => {
  const db = await getDb();
  if (parseInt(req.params.id) === req.session.user.id) return res.status(400).json({ error: 'Impossible de vous supprimer' });
  db.run("DELETE FROM animateurs WHERE id = ?", [req.params.id]);
  saveDb(); res.json({ success: true });
});

// Reset code famille
router.patch('/familles/:id/reset-code', reqAdmin, async (req, res) => {
  const db = await getDb();
  const newCode = String(Math.floor(100000 + Math.random() * 900000));
  db.run("UPDATE familles SET code = ? WHERE id = ?", [newCode, req.params.id]);
  saveDb(); res.json({ success: true, code: newCode });
});

// Reset code animateur/admin
router.patch('/animateurs/:id/reset-code', reqAdmin, async (req, res) => {
  const db = await getDb();
  const newCode = String(Math.floor(100000 + Math.random() * 900000));
  db.run("UPDATE animateurs SET code = ? WHERE id = ?", [newCode, req.params.id]);
  saveDb(); res.json({ success: true, code: newCode });
});

// ===== MODERATION =====
router.get('/publications/pending', reqAdmin, async (req, res) => {
  await getDb();
  const pubs = q(`SELECT p.*, a.prenom as anim_prenom, a.nom as anim_nom, a.avatar_color
    FROM publications p JOIN animateurs a ON p.animateur_id = a.id
    WHERE p.statut = 'en_attente' ORDER BY p.created_at DESC`);
  pubs.forEach(p => { p.medias = q("SELECT * FROM medias WHERE publication_id = ?", [p.id]); });
  res.json(pubs);
});

router.post('/publications/:id/approve', reqAdmin, async (req, res) => {
  const db = await getDb();
  db.run("UPDATE publications SET statut = 'publie' WHERE id = ?", [req.params.id]);
  saveDb(); res.json({ success: true });
});

router.post('/publications/:id/reject', reqAdmin, async (req, res) => {
  const db = await getDb();
  db.run("UPDATE publications SET statut = 'refuse' WHERE id = ?", [req.params.id]);
  saveDb(); res.json({ success: true });
});

module.exports = router;
