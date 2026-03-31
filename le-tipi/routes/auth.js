const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { getDb, saveDb } = require('../database');

// Login par code (familles ET animateurs)
router.post('/code', async (req, res) => {
  const { code } = req.body;
  const db = await getDb();

  // Check familles first
  const famResult = db.exec("SELECT * FROM familles WHERE code = ?", [code]);
  if (famResult[0] && famResult[0].values.length > 0) {
    const row = famResult[0].values[0];
    const cols = famResult[0].columns;
    const famille = {};
    cols.forEach((c, i) => famille[c] = row[i]);

    const enfantsResult = db.exec("SELECT * FROM enfants WHERE famille_id = ?", [famille.id]);
    const enfants = enfantsResult[0] ? enfantsResult[0].values.map(r => {
      const e = {};
      enfantsResult[0].columns.forEach((c, i) => e[c] = r[i]);
      return e;
    }) : [];

    req.session.user = { type: 'famille', id: famille.id, nom: famille.nom, enfants };
    return res.json({ success: true, user: req.session.user });
  }

  // Check animateurs
  const animResult = db.exec("SELECT * FROM animateurs WHERE code = ?", [code]);
  if (animResult[0] && animResult[0].values.length > 0) {
    const row = animResult[0].values[0];
    const cols = animResult[0].columns;
    const anim = {};
    cols.forEach((c, i) => anim[c] = row[i]);

    req.session.user = {
      type: anim.is_admin ? 'admin' : 'animateur',
      id: anim.id,
      prenom: anim.prenom,
      nom: anim.nom,
      email: anim.email,
      is_admin: anim.is_admin,
      besoin_validation: anim.besoin_validation,
      avatar_color: anim.avatar_color
    };
    return res.json({ success: true, user: req.session.user });
  }

  return res.status(401).json({ error: 'Code invalide' });
});

// Login animateur (email + mdp) — Espace Équipe TIPI
router.post('/animateur', async (req, res) => {
  const { email, password } = req.body;
  const db = await getDb();
  const result = db.exec("SELECT * FROM animateurs WHERE email = ?", [email]);
  if (!result[0] || result[0].values.length === 0) {
    return res.status(401).json({ error: 'Identifiants incorrects' });
  }
  const row = result[0].values[0];
  const cols = result[0].columns;
  const anim = {};
  cols.forEach((c, i) => anim[c] = row[i]);

  if (!bcrypt.compareSync(password, anim.password)) {
    return res.status(401).json({ error: 'Identifiants incorrects' });
  }

  req.session.user = {
    type: anim.is_admin ? 'admin' : 'animateur',
    id: anim.id,
    prenom: anim.prenom,
    nom: anim.nom,
    email: anim.email,
    is_admin: anim.is_admin,
    besoin_validation: anim.besoin_validation,
    avatar_color: anim.avatar_color
  };
  res.json({ success: true, user: req.session.user });
});

// Get current user
router.get('/me', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'Non connecté' });
  res.json({ user: req.session.user });
});

// Logout
router.post('/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

module.exports = router;
