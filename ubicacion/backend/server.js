const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));

let reportes = [];
const iconos = { trafico:'🚦', accidente:'⚠️', policia:'🚔', obra:'🚧', peligro:'❗' };

app.post('/api/reportes', (req, res) => {
  const { lat, lng, tipo, descripcion } = req.body;
  if (!lat || !lng || !tipo)
    return res.status(400).json({ error: 'lat, lng y tipo son requeridos' });

  const reporte = {
    id: Date.now(),
    lat: parseFloat(lat),
    lng: parseFloat(lng),
    tipo,
    descripcion: descripcion || '',
    icono: iconos[tipo] || '📍',
    timestamp: new Date().toISOString(),
  };

  reportes.push(reporte);
  return res.status(201).json({ reporte });
});

app.get('/api/reportes', (req, res) => {
  return res.json({ reportes: reportes.slice(-50) });
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

app.listen(PORT, () => console.log(`🚀 http://localhost:${PORT}`));