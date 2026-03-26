const jwt = require("jsonwebtoken");

const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;

  // Verificamos que el header exista y tenga el formato estándar "Bearer token"
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Acceso denegado: Token no proporcionado o formato incorrecto" });
  }

  // Extraemos únicamente el token
  const token = authHeader.split(" ")[1];

  try {
    // Al verificar, el payload { id, role } se extrae y se inyecta en req.user
    const verified = jwt.verify(token, process.env.JWT_SECRET);
    req.user = verified;
    next();
  } catch (error) {
    res.status(401).json({ message: "Token inválido o expirado" });
  }
};

module.exports = verifyToken;