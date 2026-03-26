from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import os

# Importamos las rutas desde tu carpeta Routes
from Routes import auth_routes
from Routes import messages
from Routes import groups
from Routes import files as files_router

import Models
from Database import engine

# ── CREACIÓN DE TABLAS ───────────────────────────────────────────────────
# Esto asegura que todas las tablas (users, groups, messages, etc.) 
# se creen en tu base de datos MySQL 'sov' al iniciar el servidor.
Models.Base.metadata.create_all(bind=engine)

# ── CONFIGURACIÓN DE ARCHIVOS ────────────────────────────────────────────
# Creamos la carpeta de uploads si no existe para guardar fotos y documentos
os.makedirs("uploads", exist_ok=True)

app = FastAPI(
    title="API de Mensajería SOV",
    description="Servidor central de comunicaciones para el Sistema Operativo Vecinal",
    version="1.0.0"
)

# ── CONFIGURACIÓN DE CORS ────────────────────────────────────────────────
# Permitimos que tu frontend (auth.js) se comunique con esta API sin bloqueos
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # En producción, podrías limitarlo a tus dominios específicos
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── ARCHIVOS ESTÁTICOS ───────────────────────────────────────────────────
# Esto permite acceder a las fotos de perfil vía: http://127.0.0.1:8000/uploads/foto.jpg
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")

# ── REGISTRO DE RUTAS ────────────────────────────────────────────────────
# Importante: auth_routes ya tiene el prefijo /auth definido internamente 
# en el archivo que corregimos, pero aquí lo reforzamos si es necesario.
app.include_router(auth_routes.router)
# Cada router ya define su propio prefijo (p. ej. messages -> /messages),
# así que no añadimos otro aquí para evitar rutas duplicadas como
# /messages/messages o /groups/groups.
app.include_router(messages.router)
app.include_router(groups.router)
app.include_router(files_router.router)

@app.get("/")
def root():
    return {
     
        "status": "online",
        "service": "Mensajería SOV",
        "database": "MySQL (SOV)"
    }
