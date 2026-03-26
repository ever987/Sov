/**
 * main.js - Versión Adaptada para Servicio de Gestión de Usuarios Externo
 * ⚠️ Úsalo en Perfil, Configuración y Vistas Administrativas.
 */

const API_URL = "http://127.0.0.1:8000"; 

/* ============================
   ⏰ FORMATEAR HORA (Sincronizado con MySQL)
============================ */
function formatTime(timestamp) {
    if (!timestamp) return "";
    let ts = timestamp;
    // Si el servicio de gestión de usuarios manda la fecha sin zona, forzamos UTC
    if (ts && !ts.endsWith("Z") && !ts.includes("+") && !ts.match(/[+-]\d{2}:\d{2}$/)) {
        ts = ts + "Z";
    }
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/* ============================
   🔐 GUARDIA DE SESIÓN (Adaptado al Login Externo)
============================ */
function requireAuth() {
    // El servicio de gestión de usuarios suele guardar estos campos tras el login
    const userId = localStorage.getItem("user_id");
    
    if (!userId || userId === "undefined" || userId === "null") {
        console.error("Acceso denegado: Sesión no encontrada en el Servicio de Gestión.");
        window.location.href = "index.html"; 
        return null;
    }

    // Retornamos el objeto completo del vecino/usuario
    return {
        id: Number(userId),
        username: localStorage.getItem("username"),
        nombre: localStorage.getItem("nombre") || "Usuario",
        foto: localStorage.getItem("foto"), // Ruta relativa o absoluta
        rol: localStorage.getItem("rol")     // Por si manejas Admin/Alumno
    };
}

/* ============================
   🖼️ TRATAMIENTO DE AVATARES EXTERNOS
============================ */
function getAvatarUrl(path) {
    if (!path || path === "null" || path === "undefined") {
        return "assets/img/default-avatar.png"; // Tu fallback local
    }
    
    // Si el servicio externo ya da la URL completa (http...), la usamos tal cual
    if (path.startsWith("http")) return path;
    
    // Si es una ruta de FastAPI (/static/...), le pegamos la base
    return `${API_URL}${path}`;
}

/* ============================
   🚪 CIERRE DE SESIÓN GLOBAL
============================ */
function logout() {
    // Limpiamos todo para que el servicio de gestión no deje basura
    localStorage.clear();
    sessionStorage.clear();
    window.location.href = "index.html";
}

/* ============================
   🚀 FETCH WRAPPER (Para llamadas limpias)
============================ */
async function apiFetch(endpoint, options = {}) {
    const response = await fetch(`${API_URL}${endpoint}`, options);
    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.detail || "Error en la conexión");
    }
    return response.json();
}