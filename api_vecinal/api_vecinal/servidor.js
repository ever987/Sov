const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const { spawn } = require('child_process');

const app = express();
const path = require('path');
app.use(cors());
app.use(express.json());
app.use(express.static('publico'));

const conexion = mysql.createConnection({
    host: '127.0.0.1', 
    user: 'root',
    password: 'everzon200406', 
    database: 'sov',
    port: 3307 
});

conexion.connect(err => {
    if (err) {
        console.error("Error conectando a MySQL:", err.message);
        return;
    }
    console.log("✅ Conectado a la base de datos MySQL");
});

app.post('/api/eventos', (req, res) => {
    const { titulo, descripcion, fecha, imagen } = req.body; 
    
    const sql = 'INSERT INTO eventos (titulo, descripcion, fecha_evento, url_imagen) VALUES (?, ?, ?, ?)';
    
    conexion.query(sql, [titulo, descripcion, fecha, imagen], (err, resultado) => {
        if (err) return res.status(500).json({ error: err.message });

        const datosJSON = JSON.stringify(req.body);
        const procesoPython = spawn('python', ['automatizacion.py', datosJSON]);

        procesoPython.stdout.on('data', (data) => {
            console.log(`🐍 Python dice: ${data}`);
        });

        res.json({ 
            mensaje: "Evento e imagen guardados correctamente"
        });
    });
});

app.get('/api/eventos', (req, res) => {
    const sql = 'SELECT * FROM eventos ORDER BY creado_en DESC';
    
    conexion.query(sql, (err, resultados) => {
        if (err) {
            return res.status(500).json({ error: "Error al leer la base de datos" });
        }
        res.json(resultados); 
    });
});

app.delete('/api/eventos/:id', (req, res) => {
    const { id } = req.params;
    const sql = 'DELETE FROM eventos WHERE id = ?';

    conexion.query(sql, [id], (err, resultado) => {
        if (err) return res.status(500).json({ error: "Error al borrar" });
        res.json({ mensaje: "Evento eliminado correctamente" });
    });
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'publico', 'index.html'));
});

const PORT = 3000;
const HOST = '0.0.0.0'; 

app.listen(PORT, HOST, () => {
    console.log(`\n🚀 API Vecinal lista para usar:`);
    console.log(` Local: http://localhost:${PORT}`);
    console.log(` Celular: http://192.168.1.8:${PORT}\n`);
});