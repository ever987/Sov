from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional
from sqlalchemy.sql import func
import Models, Schemas
from Database import get_db
import SecurityAuth

router = APIRouter(prefix="/auth", tags=["Autenticación"])

# ── REGISTRO (Sincronizado con Gestión de Usuarios) ──────────────────────
@router.post("/register", response_model=Schemas.UserResponse)
def register_user(user: Schemas.UserCreate, db: Session = Depends(get_db)):
    # 1. Verificar si el username o email ya existen
    if db.query(Models.User).filter(Models.User.username == user.username).first():
        raise HTTPException(400, "El nombre de usuario ya está en uso")
    
    if db.query(Models.User).filter(Models.User.email == user.email).first():
        raise HTTPException(400, "El correo electrónico ya está registrado")

    # 2. Crear el nuevo usuario con los campos requeridos por la DB SOV
    new_user = Models.User(
        username=user.username,
        email=user.email,
        nombre=user.nombre,  # Campo obligatorio en la nueva DB
        password_hash=SecurityAuth.get_password_hash(user.password),
        foto=user.foto or "default.png",
        telefono=user.telefono,
        direccion=user.direccion,
        rol=Models.UserRole.vecino  # Por defecto todos son vecinos
    )
    
    try:
        db.add(new_user)
        db.commit()
        db.refresh(new_user)
        return new_user
    except Exception as e:
        db.rollback()
        raise HTTPException(500, f"Error al crear el usuario: {str(e)}")


# ── LOGIN ──────────────────────────────────────────────────────────────────
@router.post("/login")
def login(user: Schemas.UserLogin, db: Session = Depends(get_db)):
    db_user = db.query(Models.User).filter(Models.User.username == user.username).first()
    
    if not db_user:
        raise HTTPException(401, "Credenciales inválidas")
        
    if not SecurityAuth.verify_password(user.password, db_user.password_hash):
        raise HTTPException(401, "Credenciales inválidas")
    
    # Actualizar last_seen al hacer login
    db_user.last_seen = func.now()
    db.commit()
    
    return {
        "user_id": db_user.id, 
        "username": db_user.username,
        "nombre": db_user.nombre,
        "foto": db_user.foto,
        "rol": db_user.rol,
        "status": "success"
    }


# ── LISTAR TODOS LOS USUARIOS ──────────────────────────────────────────────
@router.get("/users", response_model=List[Schemas.UserResponse])
def get_all_users(db: Session = Depends(get_db)):
    return db.query(Models.User).all()


# ── BUSCAR POR USERNAME ────────────────────────────────────────────────────
@router.get("/user/{username}", response_model=Schemas.UserResponse)
def get_user_by_username(username: str, db: Session = Depends(get_db)):
    user = db.query(Models.User).filter(Models.User.username == username).first()
    if not user:
        raise HTTPException(404, f"Usuario '{username}' no encontrado")
    return user


# ── ÚLTIMA CONEXIÓN (Bulk/Masivo) ─────────────────────────────────────────
@router.get("/last-seen")
def get_last_seen_bulk(user_ids: str, db: Session = Depends(get_db)):
    ids = [int(x) for x in user_ids.split(",") if x.strip().isdigit()]
    if not ids:
        return {}
        
    users = db.query(Models.User).filter(Models.User.id.in_(ids)).all()
    return {
        u.id: u.last_seen.isoformat() if u.last_seen else None
        for u in users
    }


# ══════════════════════════════════════════════════════════════
#  BLOQUEOS
# ══════════════════════════════════════════════════════════════

@router.post("/block", response_model=Schemas.BlockResponse)
def block_user(data: Schemas.BlockRequest, blocker_id: int, db: Session = Depends(get_db)):
    if blocker_id == data.blocked_id:
        raise HTTPException(400, "No puedes bloquearte a ti mismo")
        
    exists = db.query(Models.Block).filter_by(
        blocker_id=blocker_id, blocked_id=data.blocked_id
    ).first()
    
    if exists:
        raise HTTPException(400, "Este usuario ya está bloqueado")
        
    new_block = Models.Block(blocker_id=blocker_id, blocked_id=data.blocked_id)
    db.add(new_block)
    db.commit()
    db.refresh(new_block)
    return new_block


@router.delete("/block/{blocked_id}")
def unblock_user(blocked_id: int, blocker_id: int, db: Session = Depends(get_db)):
    block = db.query(Models.Block).filter_by(
        blocker_id=blocker_id, blocked_id=blocked_id
    ).first()
    
    if not block:
        raise HTTPException(404, "El bloqueo no existe")
        
    db.delete(block)
    db.commit()
    return {"message": "Usuario desbloqueado correctamente"}


@router.get("/blocks", response_model=List[Schemas.UserResponse])
def get_my_blocks(blocker_id: int, db: Session = Depends(get_db)):
    # Retorna la lista de usuarios que el usuario actual ha bloqueado
    blocks = db.query(Models.Block).filter_by(blocker_id=blocker_id).all()
    return [b.blocked for b in blocks]