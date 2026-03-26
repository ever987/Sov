// Configuración de la URL de tu API de FastAPI
const API_URL = "http://127.0.0.1:8000";

// ============================================================
// --- LÓGICA PARA LOGIN ---
// ============================================================
const loginForm = document.getElementById('loginForm');

if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        const responseMessage = document.getElementById('responseMessage');
        if (responseMessage) responseMessage.innerText = "";

        // Captura de datos del formulario de login
        const loginData = {
            username: document.getElementById('user').value.trim(),
            password: document.getElementById('pass').value.trim()
        };

        if (!loginData.username || !loginData.password) {
            alert("Debes ingresar usuario y contraseña");
            return;
        }

        try {
            const response = await fetch(`${API_URL}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(loginData)
            });

            const data = await response.json();

            if (response.ok) {
                // Limpiamos cualquier sesión previa
                localStorage.clear();

                // Guardamos la información del perfil del vecino en el navegador
                localStorage.setItem('user_id', data.user_id);
                localStorage.setItem('username', data.username);
                localStorage.setItem('nombre', data.nombre); // Nombre real del vecino
                localStorage.setItem('foto', data.foto);     // URL de su avatar
                localStorage.setItem('rol', data.rol);       // 'admin' o 'vecino'

                console.log("Sesión iniciada con éxito para:", data.nombre);

                // Redirigir a la pantalla principal del chat
                window.location.href = "chat.html";
            } else {
                const errorMsg = data.detail || "Credenciales incorrectas";
                if (responseMessage) {
                    responseMessage.innerText = "Error: " + errorMsg;
                } else {
                    alert("Error: " + errorMsg);
                }
            }

        } catch (error) {
            console.error("Error en conexión de login:", error);
            alert("No se pudo conectar con el servidor de mensajería (FastAPI).");
        }
    });
}


// ============================================================
// --- LÓGICA PARA REGISTRO ---
// ============================================================
const registerForm = document.getElementById('registerForm');

if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        // Captura de datos incluyendo el campo 'nombre' requerido por la DB SOV
        // Si no tienes el input 'reg_nombre' en tu HTML, usará el username por defecto
        const userData = {
            username: document.getElementById('reg_user').value.trim(),
            nombre: document.getElementById('reg_nombre') 
                    ? document.getElementById('reg_nombre').value.trim() 
                    : document.getElementById('reg_user').value.trim(),
            email: document.getElementById('reg_email').value.trim(),
            password: document.getElementById('reg_pass').value.trim()
        };

        // Validación de campos vacíos
        if (!userData.username || !userData.email || !userData.password) {
            alert("Usuario, Email y Contraseña son obligatorios.");
            return;
        }

        try {
            const response = await fetch(`${API_URL}/auth/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(userData)
            });

            const data = await response.json();

            if (response.ok) {
                alert("¡Registro exitoso! Ya puedes iniciar sesión.");
                window.location.href = "index.html"; // Redirigir al login
            } else {
                // Manejo de errores de validación de FastAPI (Pydantic)
                let errorMsg = "Verifica los datos";
                if (data.detail) {
                    errorMsg = typeof data.detail === 'string' 
                               ? data.detail 
                               : data.detail[0].msg;
                }
                alert("Error al registrar: " + errorMsg);
            }

        } catch (error) {
            console.error("Error en conexión de registro:", error);
            alert("Error de red: El servidor de registro no responde.");
        }
    });
}