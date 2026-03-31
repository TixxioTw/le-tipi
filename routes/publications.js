const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const { getDb, saveDb, q } = require('../database');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, '..', 'public', 'uploads', file.mimetype.startsWith('video/') ? 'videos' : 'photos'));
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2,8)}${path.extname(file.originalname)}`);
  }
});
const upload = multer({ storage, limits: { fileSize: 100*1024*1024 }, fileFilter: (req,file,cb) => {
  cb(null, file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/'));
}});

function auth(req,res,next){ if(!req.session.user) return res.status(401).json({error:'Non authentifié'}); next(); }

router.get('/', async (req, res) => {
  await getDb();
  const eid = req.query.enfant_id;
  let pubs;
  if (eid) {
    pubs = q(`SELECT DISTINCT p.*, a.prenom as anim_prenom, a.nom as anim_nom, a.avatar_color
      FROM publications p JOIN animateurs a ON p.animateur_id = a.id
      JOIN publication_enfants pe ON pe.publication_id = p.id
      WHERE p.statut='publie' AND pe.enfant_id=? ORDER BY p.created_at DESC`, [eid]);
  } else {
    pubs = q(`SELECT p.*, a.prenom as anim_prenom, a.nom as anim_nom, a.avatar_color
      FROM publications p JOIN animateurs a ON p.animateur_id = a.id
      WHERE p.statut='publie' ORDER BY p.created_at DESC`);
  }
  const db = await getDb();
  pubs.forEach(p => {
    p.medias = q("SELECT * FROM medias WHERE publication_id=?", [p.id]);
    p.commentaires = q("SELECT * FROM commentaires WHERE publication_id=? ORDER BY created_at ASC", [p.id]);
    const rr = db.exec("SELECT emoji, COUNT(*) as count FROM reactions WHERE publication_id=? GROUP BY emoji", [p.id]);
    p.reactions = rr[0] ? rr[0].values.map(r=>({emoji:r[0],count:r[1]})) : [];
    p.user_reactions = [];
    if (req.session.user) {
      const ur = db.exec("SELECT emoji FROM reactions WHERE publication_id=? AND auteur_type=? AND auteur_id=?", [p.id, req.session.user.type, req.session.user.id]);
      p.user_reactions = ur[0] ? ur[0].values.map(r=>r[0]) : [];
    }
    p.enfants_tags = q("SELECT e.id,e.prenom,e.nom FROM enfants e JOIN publication_enfants pe ON pe.enfant_id=e.id WHERE pe.publication_id=?", [p.id]);
  });
  res.json(pubs);
});

router.get('/enfants', auth, async (req, res) => {
  await getDb();
  const u = req.session.user;
  const enfants = u.type === 'famille'
    ? q("SELECT e.*,f.nom as famille_nom FROM enfants e JOIN familles f ON e.famille_id=f.id WHERE e.famille_id=?", [u.id])
    : q("SELECT e.*,f.nom as famille_nom FROM enfants e JOIN familles f ON e.famille_id=f.id ORDER BY e.prenom");
  res.json(enfants);
});

router.post('/', auth, upload.array('medias', 10), async (req, res) => {
  if (req.session.user.type==='famille') return res.status(403).json({error:'Non autorisé'});
  const { titre, contenu, enfants_ids } = req.body;
  const db = await getDb();
  const u = req.session.user;
  const statut = (u.is_admin || !u.besoin_validation) ? 'publie' : 'en_attente';
  db.run("INSERT INTO publications (titre,contenu,animateur_id,statut) VALUES (?,?,?,?)", [titre,contenu,u.id,statut]);
  const pid = q("SELECT last_insert_rowid() as id")[0].id;
  (req.files||[]).forEach(f => {
    const t = f.mimetype.startsWith('video/') ? 'video' : 'photo';
    db.run("INSERT INTO medias (publication_id,type,filename) VALUES (?,?,?)", [pid,t,`/uploads/${t==='video'?'videos':'photos'}/${f.filename}`]);
  });
  if (enfants_ids) {
    try { JSON.parse(enfants_ids).forEach(eid => {
      try { db.run("INSERT INTO publication_enfants (publication_id,enfant_id) VALUES (?,?)", [pid,eid]); } catch(e){}
    }); } catch(e){}
  }
  saveDb();
  res.json({ success: true, statut });
});

router.post('/:id/commentaires', auth, async (req, res) => {
  const db = await getDb();
  const u = req.session.user;
  const nom = u.type==='famille' ? `Famille ${u.nom}` : `${u.prenom} ${u.nom}`;
  db.run("INSERT INTO commentaires (publication_id,auteur_nom,auteur_type,auteur_id,contenu) VALUES (?,?,?,?,?)",
    [req.params.id, nom, u.type, u.id, req.body.contenu]);
  saveDb(); res.json({ success: true });
});

router.post('/:id/reactions', auth, async (req, res) => {
  const db = await getDb();
  const u = req.session.user;
  const ex = q("SELECT id FROM reactions WHERE publication_id=? AND auteur_type=? AND auteur_id=? AND emoji=?",
    [req.params.id, u.type, u.id, req.body.emoji]);
  if (ex.length > 0) db.run("DELETE FROM reactions WHERE publication_id=? AND auteur_type=? AND auteur_id=? AND emoji=?",
    [req.params.id, u.type, u.id, req.body.emoji]);
  else db.run("INSERT INTO reactions (publication_id,auteur_type,auteur_id,emoji) VALUES (?,?,?,?)",
    [req.params.id, u.type, u.id, req.body.emoji]);
  saveDb(); res.json({ success: true });
});

router.delete('/:id', auth, async (req, res) => {
  if (!req.session.user.is_admin) return res.status(403).json({error:'Interdit'});
  const db = await getDb();
  ['publication_enfants','commentaires','reactions','medias'].forEach(t => db.run(`DELETE FROM ${t} WHERE publication_id=?`, [req.params.id]));
  db.run("DELETE FROM publications WHERE id=?", [req.params.id]);
  saveDb(); res.json({ success: true });
});

module.exports = router;
