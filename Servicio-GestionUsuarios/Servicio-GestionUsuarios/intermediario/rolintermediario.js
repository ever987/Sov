const checkRole = (rolesPermitidos) => {
  return (req, res, next) => {
    // Validamos que exista req.user (creado por verifyToken) y que su rol esté permitido
    if (!req.user || !rolesPermitidos.includes(req.user.role)) {
      return res.status(403).json({ message: "No tienes permiso para realizar esta acción" });
    }
    next();
  };
};

module.exports = checkRole;