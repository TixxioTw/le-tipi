const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { getDb, saveDb, q } = require('../database');

// Login par code (familles + animateurs dont code_actif=1)
router.post('/code', async (req, res) => {
  const { code } = req.body;
  await getDb();

  // Familles
  const fam = q("SELECT * FROM familles WHERE code = ?", [code]);
  if (fam.length > 0) {
    const enfants = q("SELECT * FROM enfants WHERE famille_id = ?", [fam[0].id]);
    req.session.user = { type: 'famille', id: fam[0].id, nom: fam[0].nom, enfants };
    return res.json({ success: true, user: req.session.user });
  }

  // Animateurs (code_actif must be 1)
  const anim = q("SELECT * FROM animateurs WHERE code = ? AND code_actif = 1", [code]);
  if (anim.length > 0) {
    const a = anim[0];
    req.session.user = {
      type: a.is_admin ? 'admin' : 'animateur',
      id: a.id, prenom: a.prenom, nom: a.nom,
      identifiant: a.identifiant, is_admin: a.is_admin,
      besoin_validation: a.besoin_validation, avatar_color: a.avatar_color
    };
    return res.json({ success: true, user: req.session.user });
  }

  res.status(401).json({ error: 'Code invalide' });
});

// Login admin (identifiant + mdp)
router.post('/admin', async (req, res) => {
  const { identifiant, password } = req.body;
  await getDb();
  const rows = q("SELECT * FROM animateurs WHERE identifiant = ? AND is_admin = 1", [identifiant]);
  if (rows.length === 0) return res.status(401).json({ error: 'Identifiants incorrects' });
  const a = rows[0];
  if (!bcrypt.compareSync(password, a.password)) return res.status(401).json({ error: 'Identifiants incorrects' });
  req.session.user = {
    type: 'admin', id: a.id, prenom: a.prenom, nom: a.nom,
    identifiant: a.identifiant, is_admin: 1,
    besoin_validation: 0, avatar_color: a.avatar_color
  };
  res.json({ success: true, user: req.session.user });
});

router.get('/me', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'Non connecté' });
  res.json({ user: req.session.user });
});

router.post('/logout', (req, res) => { req.session.destroy(); res.json({ success: true }); });

module.exports = router;
