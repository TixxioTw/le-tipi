const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const path = require('path');
const fs = require('fs');
const { getDb, saveDb, q } = require('./database');
const bcrypt = require('bcryptjs');

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(session({ secret: 'tipi-latribudetorce-2024', resave: false, saveUninitialized: false, cookie: { maxAge: 7*24*60*60*1000 } }));
app.use(express.static(path.join(__dirname, 'public')));

['photos','videos'].forEach(d => {
  const dir = path.join(__dirname, 'public', 'uploads', d);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/publications', require('./routes/publications'));

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'views', 'index.html')));
app.get('/blog', (req, res) => res.sendFile(path.join(__dirname, 'views', 'blog.html')));
app.get('/admin', (req, res) => res.redirect('/blog'));

async function start() {
  const db = await getDb();
  const admins = q("SELECT COUNT(*) as c FROM animateurs WHERE is_admin = 1");
  if (!admins[0] || admins[0].c === 0) {
    const hash = bcrypt.hashSync('XzezfR=72.', 10);
    db.run("INSERT INTO animateurs (prenom, nom, identifiant, password, code, code_actif, besoin_validation, is_admin, avatar_color) VALUES (?,?,?,?,?,?,?,?,?)",
      ['Thomas','Paulin','thomas.paulin', hash, '170408', 0, 0, 1, '#2d6341']);
    saveDb();
    console.log('✅ Admin créé : thomas.paulin / XzezfR=72. / Code: 170408');
  }
  app.listen(PORT, () => {
    console.log(`\n  ⛺  LE TIPI — La Tribu de Torcé\n  🌐  http://localhost:${PORT}\n`);
  });
}
start();
