//  Lógica de autenticación y conexión con API REST


const API = "http://localhost:3000/api/auth";

//  ROL SELECCIONADO EN LOGIN 
let currentRole = "Vecino";

function selectRole(role) {
  currentRole = role;
  document.querySelectorAll(".role-btn").forEach((b) => b.classList.remove("active"));
  const btn = document.getElementById("btn-" + role);
  if (btn) btn.classList.add("active");
}

//TABS LOGIN / REGISTER 
function switchTab(tab) {
  document.getElementById("form-login").style.display    = tab === "login"    ? "block" : "none";
  document.getElementById("form-register").style.display = tab === "register" ? "block" : "none";
  document.getElementById("tab-login").classList.toggle("active",    tab === "login");
  document.getElementById("tab-register").classList.toggle("active", tab === "register");
  clearErrors();
}

// MOSTRAR / OCULTAR CONTRASEÑA
function togglePass(inputId, btn) {
  const input = document.getElementById(inputId);
  if (input.type === "password") {
    input.type = "text";
    btn.textContent = "🙈";
  } else {
    input.type = "password";
    btn.textContent = "👁";
  }
}

// LIMPIAR ERRORES 
function clearErrors() {
  ["login-error", "register-error"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) { el.textContent = ""; el.style.display = "none"; }
  });
}

function showError(id, msg) {
  const el = document.getElementById(id);
  if (el) { el.textContent = msg; el.style.display = "block"; }
}

// BOTÓN LOADING STATE 
function setLoading(btnId, loading) {
  const btn  = document.getElementById(btnId);
  if (!btn) return;
  const text   = btn.querySelector(".btn-text");
  const loader = btn.querySelector(".btn-loader");
  btn.disabled        = loading;
  btn.style.opacity   = loading ? "0.7" : "1";
  if (text)   text.style.display   = loading ? "none"  : "inline";
  if (loader) loader.style.display = loading ? "inline" : "none";
}

//  LOGIN
async function handleLogin(e) {
  e.preventDefault();
  clearErrors();

  const email    = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;

  setLoading("loginBtn", true);

  try {
    const res  = await fetch(`${API}/login`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ email, password }),
    });

    const data = await res.json();

    if (!res.ok) {
      showError("login-error", data.message || "Error al iniciar sesión");
      setLoading("loginBtn", false);
      return;
    }

    // Guardamos token y rol en localStorage
    localStorage.setItem("sov_token", data.token);
    localStorage.setItem("sov_role",  currentRole);

    // Si "Recordarme" está activo, guardamos el email
    const remember = document.getElementById("remember");
    if (remember && remember.checked) {
      localStorage.setItem("sov_email", email);
    } else {
      localStorage.removeItem("sov_email");
    }

    showToast(
      currentRole === "admin" ? "🛡️" : "🏠",
      currentRole === "admin"
        ? "Bienvenido, Administrador"
        : "Bienvenido a Lomas del Campo 🎉"
    );

    // Redirige al dashboard
    setTimeout(() => { window.location.href = "menu.html"; }, 1000);

  } catch (err) {
    showError("login-error", "No se pudo conectar con el servidor. ¿Está corriendo la API?");
    setLoading("loginBtn", false);
  }
}

//  REGISTER

async function handleRegister(e) {
  e.preventDefault();
  clearErrors();

  const name     = document.getElementById("reg-name").value.trim();
  const email    = document.getElementById("reg-email").value.trim();
  const password = document.getElementById("reg-password").value;

  if (password.length < 6) {
    showError("register-error", "La contraseña debe tener al menos 6 caracteres");
    return;
  }

  setLoading("registerBtn", true);

  try {
    const res  = await fetch(`${API}/register`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ name, email, password }),
    });

    const data = await res.json();

    if (!res.ok) {
      showError("register-error", data.message || "Error al registrarse");
      setLoading("registerBtn", false);
      return;
    }

    showToast("✅", "Cuenta creada. Ahora inicia sesión");
    setLoading("registerBtn", false);
    setTimeout(() => switchTab("login"), 1200);

  } catch (err) {
    showError("register-error", "No se pudo conectar con el servidor. ¿Está corriendo la API?");
    setLoading("registerBtn", false);
  }
}


//  INICIO


// Verificar sesión activa al cargar menu.html
async function initDashboard() {
  const token = localStorage.getItem("sov_token");
  const role  = localStorage.getItem("sov_role");

  if (!token) {
    window.location.href = "index.html";
    return;
  }

  // Mostrar nav según rol
  const navVecino = document.getElementById("nav-vecino");
  const navAdmin  = document.getElementById("nav-admin");
  if (navVecino && navAdmin) {
    navVecino.style.display = role === "admin" ? "none"  : "block";
    navAdmin.style.display  = role === "admin" ? "block" : "none";
  }

  // Obtener datos del usuario desde la API
  try {
    const res  = await fetch(`${API}/profile`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (res.status === 401) {
      // Token expirado
      logout();
      return;
    }

    const user = await res.json();

    // Rellenar nombre y avatar
    const firstName = user.name ? user.name.split(" ")[0] : "Vecino";
    const initials  = user.name ? user.name.split(" ").map(w => w[0]).join("").slice(0,2).toUpperCase() : "?";

    const elName    = document.getElementById("user-name-display");
    const elAvatar  = document.getElementById("user-avatar");
    const elWelcome = document.getElementById("welcome-name");
    const elBadge   = document.getElementById("role-badge");
    const elProfName  = document.getElementById("profile-name");
    const elProfEmail = document.getElementById("profile-email");
    const elProfAvatar= document.getElementById("profile-avatar");

    if (elName)      elName.textContent    = firstName;
    if (elAvatar)    elAvatar.textContent  = initials;
    if (elWelcome)   elWelcome.textContent = firstName;
    if (elBadge)     elBadge.textContent   = role === "admin" ? "Admin" : "Residente";
    if (elProfName)  elProfName.value      = user.name  || "";
    if (elProfEmail) elProfEmail.value     = user.email || "";
    if (elProfAvatar)elProfAvatar.textContent = initials;

    // Guardar id para update/delete
    localStorage.setItem("sov_user_id", user.id);

  } catch (err) {
    console.error("Error cargando perfil:", err);
  }
}

// NAVEGACIÓN ENTRE SECCIONES 
function showSection(name) {
  document.querySelectorAll(".section").forEach((s) => s.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));

  const section = document.getElementById("section-" + name);
  if (section) section.classList.add("active");

  // Marcar nav activo
  event.currentTarget && event.currentTarget.classList.add("active");

  // Actualizar título
  const titles = {
    inicio:     "Inicio",
    anuncios:   "Anuncios",
    visitas:    "Mis visitas",
    reportes:   "Reportar incidencia",
    perfil:     "Mi perfil",
    residentes: "Residentes",
    accesos:    "Control de accesos",
  };
  const el = document.getElementById("page-title");
  if (el) el.textContent = titles[name] || name;

  return false;
}

// ACTUALIZAR PERFIL 
async function updateProfile() {
  const token  = localStorage.getItem("sov_token");
  const userId = localStorage.getItem("sov_user_id");
  const errEl  = document.getElementById("profile-error");

  const updates = {};
  const name     = document.getElementById("profile-name")?.value.trim();
  const email    = document.getElementById("profile-email")?.value.trim();
  const password = document.getElementById("profile-password")?.value;

  if (name)     updates.name     = name;
  if (email)    updates.email    = email;
  if (password) updates.password = password;

  if (Object.keys(updates).length === 0) {
    if (errEl) { errEl.textContent = "No hay cambios para guardar"; errEl.style.display = "block"; }
    return;
  }

  try {
    const res  = await fetch(`${API}/user/${userId}`, {
      method:  "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization:  `Bearer ${token}`,
      },
      body: JSON.stringify(updates),
    });

    const data = await res.json();

    if (!res.ok) {
      if (errEl) { errEl.textContent = data.message || "Error al actualizar"; errEl.style.display = "block"; }
      return;
    }

    showToast("✅", "Perfil actualizado correctamente");
    if (errEl) errEl.style.display = "none";

    // Limpiar campo contraseña tras actualizar
    const passEl = document.getElementById("profile-password");
    if (passEl) passEl.value = "";

  } catch (err) {
    if (errEl) { errEl.textContent = "Error de conexión con el servidor"; errEl.style.display = "block"; }
  }
}

// ELIMINAR CUENTA 
function openDeleteModal() {
  document.getElementById("delete-modal").classList.add("open");
}

function closeDeleteModal() {
  document.getElementById("delete-modal").classList.remove("open");
}

async function deleteAccount() {
  const token  = localStorage.getItem("sov_token");
  const userId = localStorage.getItem("sov_user_id");
  const btn    = document.getElementById("confirmDeleteBtn");

  // Estado del login
  btn.disabled = true;
  btn.querySelector(".btn-text").style.display  = "none";
  btn.querySelector(".btn-loader").style.display = "inline";

  try {
    const res = await fetch(`${API}/${userId}`, {
      method:  "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });

    const data = await res.json();

    if (!res.ok) {
      closeDeleteModal();
      showToast("❌", data.message || "Error al eliminar la cuenta");
      btn.disabled = false;
      btn.querySelector(".btn-text").style.display  = "inline";
      btn.querySelector(".btn-loader").style.display = "none";
      return;
    }

    // Limpiar sesión y redirigir
    localStorage.removeItem("sov_token");
    localStorage.removeItem("sov_role");
    localStorage.removeItem("sov_user_id");

    showToast("🗑️", "Cuenta eliminada. Hasta pronto.");
    setTimeout(() => { window.location.href = "index.html"; }, 1500);

  } catch (err) {
    closeDeleteModal();
    showToast("❌", "No se pudo conectar con el servidor");
    btn.disabled = false;
    btn.querySelector(".btn-text").style.display  = "inline";
    btn.querySelector(".btn-loader").style.display = "none";
  }
}

// CERRAR SESIÓN 
function logout() {
  localStorage.removeItem("sov_token");
  localStorage.removeItem("sov_role");
  localStorage.removeItem("sov_user_id");
  window.location.href = "index.html";
}

// TOAST 
function showToast(icon, msg) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  document.getElementById("toast-icon").textContent = icon;
  document.getElementById("toast-msg").textContent  = msg;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 3500);
}

//  detectar qué página estamos cargando
document.addEventListener("DOMContentLoaded", () => {
  const page = window.location.pathname;

  if (page.includes("menu.html")) {
    // Si ya hay sesión activa al llegar a index, redirigir directo
    initDashboard();
  } else {
    // index.html — si ya hay token válido, ir al dashboard
    const token = localStorage.getItem("sov_token");
    if (token) {
      window.location.href = "menu.html";
    }

    // Rellenar email si "Recordarme" estaba activo
    const savedEmail = localStorage.getItem("sov_email");
    const emailInput = document.getElementById("login-email");
    if (savedEmail && emailInput) {
      emailInput.value = savedEmail;
      const remember = document.getElementById("recordar");
      if (remember) remember.checked = true;
    }
  }
});