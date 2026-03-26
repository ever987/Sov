const connection = require("../config/Basedatos");
// Envolvemos la conexión en promesas para usar async/await
const db = connection.promise(); 

async function findUserByEmail(email) {
  // Cambiamos a la tabla 'users' (que ya usabas) pero asegurando que los campos existan en SOV
  const sql = "SELECT * FROM users WHERE email = ?";
  const [rows] = await db.query(sql, [email]);
  return rows[0]; 
}

async function findUserById(id) {
  const sql = "SELECT * FROM users WHERE id = ?";
  const [rows] = await db.query(sql, [id]);
  return rows[0];
}

// Eliminamos getRoleByName ya que ahora el rol es un ENUM directo en la tabla 'users'
// Si necesitas validar el rol, se hace directamente sobre el string 'admin' o 'vecino'

async function createUser(username, nombre, email, passwordHash, foto = 'default.png', telefono = null, direccion = null) {
  // Ajustado a la nueva estructura de la tabla 'users' en la DB SOV
  const sql = `INSERT INTO users 
    (username, nombre, email, password_hash, foto, telefono, direccion, rol) 
    VALUES (?, ?, ?, ?, ?, ?, ?, 'vecino')`;
  
  const [result] = await db.query(sql, [username, nombre, email, passwordHash, foto, telefono, direccion]);
  return result.insertId;
}

// La función createProfile se elimina porque ya no existe la tabla 'profiles' 
// (Toda la info vive ahora en 'users')

async function logAction(userId, action) {
  // Nota: Asegúrate de que la tabla 'registroacciones' exista en SOV o cámbiala por 'reportes'
  const sql = "INSERT INTO reportes (usuario_id, nombre_reporte, descripcion) VALUES (?, ?, ?)";
  await db.query(sql, [userId, 'LOG_ACTION', action]); 
}

async function updateUser(id, updates) {
  const fields = [];
  const values = [];
  
  // Mapeo de campos antiguos a nuevos si es necesario
  // Ejemplo: si envías 'password', lo cambiamos a 'password_hash'
  if (updates.password) {
    updates.password_hash = updates.password;
    delete updates.password;
  }
  if (updates.name) {
    updates.nombre = updates.name;
    delete updates.name;
  }

  for (const key in updates) {
    fields.push(`${key} = ?`);
    values.push(updates[key]);
  }
  
  if (fields.length === 0) return null;
  
  values.push(id);
  const sql = `UPDATE users SET ${fields.join(", ")} WHERE id = ?`;
  await db.query(sql, values);
  
  return findUserById(id);
}

async function deleteUser(id) {
  // Ya no necesitas borrar 'profiles' porque usamos ON DELETE CASCADE en la DB SOV
  // Al borrar al usuario, se borrarán sus mensajes, reportes y ubicaciones automáticamente.
  await db.query("DELETE FROM users WHERE id = ?", [id]);
}

module.exports = { 
  findUserByEmail, 
  findUserById, 
  createUser, 
  logAction,
  updateUser,
  deleteUser
};