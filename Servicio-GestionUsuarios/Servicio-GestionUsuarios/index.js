require("dotenv").config();
const express = require("express");
const cors = require("cors");
const connection = require("./config/Basedatos"); // Importa la conexión ya configurada
const authRoutes = require("./Rutas/auth");

const app = express();

app.use(cors());
app.use(express.json()); 

// Las rutas de autenticación ya usan las funciones de mysql2
app.use("/api/auth", authRoutes);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Servidor corriendo en el puerto ${PORT}`);
});
