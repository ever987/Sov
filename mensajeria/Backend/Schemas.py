from pydantic import BaseModel, EmailStr
from datetime import datetime
from typing import List, Optional


# ── USUARIOS ───────────────────────────────────────────────────────────────
class UserCreate(BaseModel):
    username: str
    email: EmailStr
    password: str  # Se recibe como 'password' y se procesa a 'password_hash' en el CRUD
    nombre: str
    foto: Optional[str] = "default.png"
    telefono: Optional[str] = None
    direccion: Optional[str] = None

class UserLogin(BaseModel):
    username: str
    password: str

class UserResponse(BaseModel):
    id: int
    username: str
    email: str
    nombre: str            # ← NUEVO: Sincronizado con Gestión de Usuarios
    foto: Optional[str]    # ← NUEVO: Para mostrar en el chat
    rol: str               # ← NUEVO: 'admin' o 'vecino'
    created_at: datetime
    last_seen: Optional[datetime] = None

    class Config:
        from_attributes = True


# ── MENSAJES PRIVADOS ──────────────────────────────────────────────────────
class MessageCreate(BaseModel):
    sender_id: int
    receiver_id: int
    content: Optional[str] = None
    msg_type: str = "text"
    file_url: Optional[str] = None
    file_name: Optional[str] = None
    is_forwarded: bool = False

class MessageResponse(BaseModel):
    id: int
    sender_id: int
    sender_username: str
    receiver_id: int
    content: Optional[str] = None
    msg_type: str
    file_url: Optional[str] = None
    file_name: Optional[str] = None
    timestamp: datetime
    is_delivered: bool
    is_read: bool
    is_forwarded: bool

    class Config:
        from_attributes = True


# ── GRUPOS ─────────────────────────────────────────────────────────────────
class GroupCreate(BaseModel):
    name: str
    member_ids: List[int]
    description: Optional[str] = ""

class MemberWithRole(BaseModel):
    id: int
    username: str
    nombre: str        # ← NUEVO: Para ver quién está en el grupo
    foto: Optional[str] # ← NUEVO: Miniatura en lista de miembros
    role: str          # Rol dentro del grupo (member/admin)
    
    class Config:
        from_attributes = True

class GroupResponse(BaseModel):
    id: int
    name: str
    description: Optional[str] = ""
    admin_only: bool
    members: List[MemberWithRole]

    class Config:
        from_attributes = True


# ── MENSAJE DE GRUPO ───────────────────────────────────────────────────────
class GroupMessageCreate(BaseModel):
    sender_id: int
    group_id: int
    content: Optional[str] = None
    msg_type: str = "text"
    is_forwarded: bool = False

class GroupMessageResponse(BaseModel):
    id: int
    sender_id: int
    sender_username: str
    sender_nombre: Optional[str] = None # ← NUEVO: Para mostrar "Juan: Hola" en el grupo
    group_id: int
    content: Optional[str] = None
    msg_type: str
    file_url: Optional[str] = None
    file_name: Optional[str] = None
    timestamp: datetime
    is_forwarded: bool

    class Config:
        from_attributes = True


# ── BLOQUEOS ───────────────────────────────────────────────────────────────
class BlockRequest(BaseModel):
    blocked_id: int

class BlockResponse(BaseModel):
    blocker_id: int
    blocked_id: int
    created_at: datetime

    class Config:
        from_attributes = True


# ── MENSAJES FIJADOS ──────────────────────────────────────────────────────
class PinPrivateRequest(BaseModel):
    message_id: int
    message_content: Optional[str] = None
    pinned_by: int
    user1_id: int
    user2_id: int

class PinGroupRequest(BaseModel):
    message_id: int
    message_content: Optional[str] = None
    pinned_by: int
    group_id: int

class PinnedResponse(BaseModel):
    id: int
    message_id: int
    message_type: str
    message_content: Optional[str] = None
    pinned_by: int
    pinned_at: datetime
    group_id: Optional[int] = None

    class Config:
        from_attributes = True


# ── MENSAJES DESTACADOS ────────────────────────────────────────────────────
class StarRequest(BaseModel):
    user_id: int
    message_id: int
    message_type: str  # "private" | "group"

class StarredResponse(BaseModel):
    id: int
    user_id: int
    message_id: int
    message_type: str
    starred_at: datetime

    class Config:
        from_attributes = True


# ── REPORTES (API VECINAL - OPCIONAL) ─────────────────────────────────────
class ReporteResponse(BaseModel):
    id: int
    nombre_reporte: str
    descripcion: str
    estatus: str
    fecha_creacion: datetime

    class Config:
        from_attributes = True