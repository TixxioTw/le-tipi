const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const path = require('path');
const fs = require('fs');
const { getDb, saveDb } = require('./database');
const bcrypt = require('bcryptjs');

const app = express();
const PORT = 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(session({
  secret: 'tipi-latribudetorce-secret-2024',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, 'public')));

// Ensure upload dirs
['photos', 'videos'].forEach(d => {
  const dir = path.join(__dirname, 'public', 'uploads', d);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// Routes
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const publicationsRoutes = require('./routes/publications');

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/publications', publicationsRoutes);

// Pages
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'views', 'index.html')));
app.get('/login', (req, res) => res.redirect('/'));
app.get('/admin', (req, res) => res.redirect('/blog'));
app.get('/blog', (req, res) => res.sendFile(path.join(__dirname, 'views', 'blog.html')));

// Init DB and create default admin
async function start() {
  const db = await getDb();

  // Create default admin if none exists
  const admin = db.exec("SELECT COUNT(*) as c FROM animateurs WHERE is_admin = 1");
  if (!admin[0] || admin[0].values[0][0] === 0) {
    const hash = bcrypt.hashSync('admin123', 10);
    db.run(
      "INSERT INTO animateurs (prenom, nom, email, password, code, besoin_validation, is_admin, avatar_color) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      ['Admin', 'Torcé', 'admin@tipi.latribudetorce.fr', hash, null, 0, 1, '#2d6341']
    );
    saveDb();
    console.log('✅ Compte admin créé : admin@tipi.latribudetorce.fr / admin123');
  }

  app.listen(PORT, () => {
    console.log('');
    console.log('  ⛺  LE TIPI — La Tribu de Torcé');
    console.log('  ─────────────────────────────────');
    console.log(`  🌐  http://localhost:${PORT}`);
    console.log('  👤  Admin : admin@tipi.latribudetorce.fr / admin123');
    console.log('');
  });
}

start();
