const mysql = require("mysql2");

const connection = mysql.createConnection({
  host: "localhost",
  port: 3307,
  user: "root",
  password: "everzon200406",
  database: "sov",
});

connection.connect(err => {
  if (err) {
    console.log("Error MySQL:", err);
  } else {
    console.log(" Conectado a MySQL");
  }
});

// Exportamos la conexión estándar (se convertirá en promesas en el modelo)
module.exports = connection;