const express = require('express');
const Database = require('better-sqlite3');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- Municipios e utilidades ---
const MUNICIPIOS_SRS = [
  "Alpinópolis","Alterosa","Arceburgo","Areado","Bom Jesus da Penha",
  "Carmo do Rio Claro","Cássia","Claraval","Conceição da Aparecida",
  "Delfinópolis","Fortaleza de Minas","Guaranésia","Guaxupé","Ibiraci",
  "Itamogi","Itaú de Minas","Jacuí","Monte Santo de Minas","Nova Resende",
  "Passos","Pimenta","Pratápolis","São João Batista do Glória",
  "São José da Barra","São Roque de Minas","São Sebastião do Paraíso",
  "São Tomás de Aquino"
];

function gerarSenhaMunicipio(nome) {
  const nfkd = nome.normalize('NFKD');
  const ascii = nfkd.replace(/[^\u0000-\u007F]/g, '');
  const limpo = ascii.replace(/[^a-zA-Z]/g, '').toLowerCase();
  return limpo.slice(0, 3) + '12345';
}

// --- Database setup ---
const db = new Database(path.join(__dirname, 'pdceaf_database.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS usuarios (
    username TEXT PRIMARY KEY,
    password TEXT,
    role TEXT
  );
  CREATE TABLE IF NOT EXISTS registros (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_criador TEXT,
    municipio TEXT,
    nome TEXT,
    cpf TEXT,
    num_sigaf TEXT,
    num_sei TEXT,
    medicamento TEXT,
    status_sigaf TEXT,
    data_envio TEXT,
    situacao_caf TEXT,
    analisado_por TEXT,
    resolvido INTEGER
  );
`);

// Seed admin
const insertUser = db.prepare('INSERT OR REPLACE INTO usuarios VALUES (?, ?, ?)');
insertUser.run('srsmedpassos@gmail.com', 'srs123456', 'admin');
for (const cidade of MUNICIPIOS_SRS) {
  const senha = gerarSenhaMunicipio(cidade);
  const role = cidade === 'Passos' ? 'admin' : 'user';
  insertUser.run(cidade, senha, role);
}

// --- API Routes ---

// Login
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const row = db.prepare('SELECT role FROM usuarios WHERE username = ? AND password = ?').get(username, password);
  if (row) {
    res.json({ success: true, username, role: row.role });
  } else {
    res.json({ success: false, message: 'Usuário ou senha incorretos.' });
  }
});

// List municipios
app.get('/api/municipios', (req, res) => {
  res.json(MUNICIPIOS_SRS);
});

// Get registros (filtered by role)
app.get('/api/registros', (req, res) => {
  const { username, role } = req.query;
  let rows;
  if (role === 'admin') {
    rows = db.prepare('SELECT * FROM registros ORDER BY id ASC').all();
  } else {
    rows = db.prepare('SELECT * FROM registros WHERE usuario_criador = ? ORDER BY id ASC').all(username);
  }
  res.json(rows);
});

// Create registro
app.post('/api/registros', (req, res) => {
  const r = req.body;
  const stmt = db.prepare(`INSERT INTO registros (usuario_criador, municipio, nome, cpf, num_sigaf, num_sei, medicamento, status_sigaf, data_envio, situacao_caf, analisado_por, resolvido) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const info = stmt.run(r.usuario_criador, r.municipio, r.nome, r.cpf, r.num_sigaf, r.num_sei, r.medicamento, r.status_sigaf, r.data_envio, r.situacao_caf, r.analisado_por, r.resolvido ? 1 : 0);
  res.json({ success: true, id: info.lastInsertRowid });
});

// Update registro
app.put('/api/registros/:id', (req, res) => {
  const r = req.body;
  const stmt = db.prepare(`UPDATE registros SET municipio=?, nome=?, cpf=?, num_sigaf=?, num_sei=?, medicamento=?, status_sigaf=?, data_envio=?, situacao_caf=?, analisado_por=?, resolvido=? WHERE id=?`);
  stmt.run(r.municipio, r.nome, r.cpf, r.num_sigaf, r.num_sei, r.medicamento, r.status_sigaf, r.data_envio, r.situacao_caf, r.analisado_por, r.resolvido ? 1 : 0, req.params.id);
  res.json({ success: true });
});

// Delete registro
app.delete('/api/registros/:id', (req, res) => {
  db.prepare('DELETE FROM registros WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// Export CSV
app.get('/api/export/csv', (req, res) => {
  const { username, role } = req.query;
  let rows;
  if (role === 'admin') {
    rows = db.prepare('SELECT * FROM registros ORDER BY id ASC').all();
  } else {
    rows = db.prepare('SELECT * FROM registros WHERE usuario_criador = ? ORDER BY id ASC').all(username);
  }
  if (rows.length === 0) { res.send(''); return; }
  const headers = Object.keys(rows[0]);
  const csvLines = [headers.join(',')];
  for (const row of rows) {
    csvLines.push(headers.map(h => {
      let v = row[h];
      if (v === null || v === undefined) v = '';
      v = String(v);
      if (v.includes(',') || v.includes('"') || v.includes('\n')) v = '"' + v.replace(/"/g, '""') + '"';
      return v;
    }).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename=PDCEAF_Export.csv');
  res.send('\uFEFF' + csvLines.join('\n'));
});

// Fallback to index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`PDCEAF Server running on port ${PORT}`);
});
