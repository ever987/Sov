const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const userModel = require("../Modelos/user"); 
const verifyToken = require("../intermediario/intermediarioautentica");
const checkRole = require("../intermediario/rolintermediario");

const router = express.Router();

router.post("/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: "Faltan campos" });
    }

    const existingUser = await userModel.findUserByEmail(email);
    if (existingUser) {
      return res.status(400).json({ message: "El usuario ya existe" });
    }

    // Obtenemos el role_id de "Vecino" para cumplir con la constraint de la BD
    const roleName = "Vecino";
    const roleRecord = await userModel.getRoleByName(roleName);
    
    if (!roleRecord) {
      return res.status(500).json({ message: "Error interno: Rol por defecto no encontrado" });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // 1. Insertar en users
    const userId = await userModel.createUser(name, email, hashedPassword, roleName, roleRecord.id);
    
    // 2. Crear perfil vacío en profiles
    await userModel.createProfile(userId);

    // 3. Registrar acción de creación
    await userModel.logAction(userId, "register");

    res.status(201).json({ message: "Usuario registrado correctamente" });

  } catch (error) {
    console.error("ERROR REAL:", error);
    res.status(500).json({ message: "Error en el servidor" });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "Faltan campos" });
    }

    
    const user = await userModel.findUserByEmail(email); 
    
    if (!user) {
      return res.status(400).json({ message: "Usuario no encontrado" });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Contraseña incorrecta" });
    }

    // Registrar acción en la tabla registroacciones
    await userModel.logAction(user.id, "login");

    const token = jwt.sign(
      { id: user.id, role: user.role }, // En MySQL usamos user.id, no user._id
      process.env.JWT_SECRET,
      { expiresIn: "2h" }
    );

    res.json({
      message: "Login exitoso",
      token
    });

  } catch (error) {
    console.log("Error de login:", error);
    res.status(500).json({ message: "Error en servidor" });
  }
});


router.get("/profile", verifyToken, async (req, res) => {
  try {
    const user = await userModel.findUserById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: "Usuario no encontrado" });
    }
    
    delete user.password; // Ocultamos el password en la respuesta
    res.json(user);
  } catch (error) {
    res.status(500).json({ message: "Error al obtener perfil" });
  }
});


router.get("/admin", verifyToken, checkRole(["admin"]), (req, res) => {
  res.json({ message: "Bienvenido admin" });
});


router.put("/user/:id", verifyToken, async (req, res) => {
  try {
    const { id } = req.params;

    // Casteamos a string para asegurar comparación estricta entre jwt payload y params
    if (String(req.user.id) !== String(id) && req.user.role !== "admin") {
      return res.status(403).json({ message: "No autorizado" });
    }

    const allowedFields = ["name", "email", "password"];
    const updates = {};

    Object.keys(req.body).forEach((key) => {
      if (allowedFields.includes(key)) {
        updates[key] = req.body[key];
      }
    });

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: "No hay campos válidos para actualizar" });
    }

    if (updates.password) {
      const salt = await bcrypt.genSalt(10);
      updates.password = await bcrypt.hash(updates.password, salt);
    }

    const updatedUser = await userModel.updateUser(id, updates);
    if (updatedUser) delete updatedUser.password;

    await userModel.logAction(id, "update");

    res.json(updatedUser);

  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error al actualizar", error: error.message });
  }
});


router.delete("/:id", verifyToken, async (req, res) => {
  try {
    const { id } = req.params;

    if (req.user.role !== "admin" && String(req.user.id) !== String(id)) {
      return res.status(403).json({ message: "No autorizado" });
    }

    const user = await userModel.findUserById(id);
    if (!user) {
      return res.status(404).json({ message: "Usuario no encontrado" });
    }

    // Registramos la acción justo ANTES de borrar el usuario
    await userModel.logAction(id, "delete");
    await userModel.deleteUser(id);

    return res.json({ message: "Usuario eliminado" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error al eliminar", error: error.message });
  }
});

module.exports = router;