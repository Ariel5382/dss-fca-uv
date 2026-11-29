const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

// Sirve tu frontend (index.html, css/, js/)
app.use(express.static(path.join(__dirname)));

// Configuración de conexión a MySQL (ajusta tu usuario y contraseña)
const pool = mysql.createPool({
  host: 'localhost',
  user: 'root',
  password: '', // <-- Pon aquí tu contraseña de MySQL
  database: 'dss_fca_uv',
  waitForConnections: true,
  connectionLimit: 10
});

// 1. Prueba de conexión y lectura de usuarios
app.get('/api/usuarios', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, rol, nombre, matricula, genero, programa_educativo, seccion, correo, horario FROM Usuarios');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Consulta directa a la Vista OLAP
app.get('/api/olap', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM Vista_Hechos_OLAP');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Actualizar Mi Perfil (solo sección, horario y contraseña)
app.put('/api/perfil/:id', async (req, res) => {
  const { seccion, horario, password } = req.body;
  try {
    await pool.query(
      `UPDATE Usuarios
       SET seccion = ?, horario = ?, password_hash = COALESCE(NULLIF(?, ''), password_hash)
       WHERE id = ?`,
      [seccion || null, horario, password || '', req.params.id]
    );
    res.json({ ok: true, message: 'Perfil actualizado en MySQL' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Servidor DSS FCA-UV corriendo en http://localhost:${PORT}`);
});