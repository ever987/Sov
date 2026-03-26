from fastapi import APIRouter, UploadFile, File, Form, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy.sql import func
from Database import get_db
import Models, Schemas
import os, uuid, shutil

router = APIRouter(prefix="/files", tags=["Archivos"])

# Configuración de almacenamiento
UPLOAD_DIR = "uploads"
MAX_SIZE = 50 * 1024 * 1024  # 50 MB

# Diccionario de extensiones permitidas
ALLOWED = {
    ".jpg": ".jpg", ".jpeg": ".jpeg", ".png": ".png", ".gif": ".gif", ".webp": ".webp",
    ".mp4": ".mp4", ".mov": ".mov", ".avi": ".avi", ".mkv": ".mkv", ".webm": ".webm",
    ".mp3": ".mp3", ".wav": ".wav", ".ogg": ".ogg", ".m4a": ".m4a",
    ".pdf": ".pdf", ".doc": ".doc", ".docx": ".docx",
    ".xls": ".xls", ".xlsx": ".xlsx",
    ".ppt": ".ppt", ".pptx": ".pptx",
    ".txt": ".txt", ".csv": ".csv",
}

IMG_EXTS = {".jpg", ".jpeg", ".png", ".gif", ".webp"}
VIDEO_EXTS = {".mp4", ".mov", ".avi", ".mkv", ".webm"}
AUDIO_EXTS = {".mp3", ".wav", ".ogg", ".m4a"}

# ── FUNCIONES AUXILIARES ────────────────────────────────────────────────

def get_msg_type(ext: str) -> str:
    if ext in IMG_EXTS:   return "image"
    if ext in VIDEO_EXTS: return "video"
    if ext in AUDIO_EXTS: return "audio"
    return "file"

def save_file(upload: UploadFile) -> tuple[str, str]:
    ext = os.path.splitext(upload.filename)[1].lower()
    if ext not in ALLOWED:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Formato no permitido: {ext}")
    
    unique_name = f"{uuid.uuid4().hex}{ext}"
    dest = os.path.join(UPLOAD_DIR, unique_name)
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    
    with open(dest, "wb") as f:
        shutil.copyfileobj(upload.file, f)
    
    size = os.path.getsize(dest)
    if size > MAX_SIZE:
        os.remove(dest)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Archivo demasiado grande (máx 50 MB)")
    
    return f"/uploads/{unique_name}", get_msg_type(ext)

def update_last_seen(user_id: int, db: Session):
    db.query(Models.User).filter(Models.User.id == user_id).update(
        {"last_seen": func.now()}, synchronize_session=False
    )

# ── POST /files/private ─ ENVÍO DE ARCHIVO PRIVADO ───────────────────────
@router.post("/private", response_model=Schemas.MessageResponse)
def send_private_file(
    sender_id:   int        = Form(...),
    receiver_id: int        = Form(...),
    file:        UploadFile = File(...),
    db:          Session    = Depends(get_db)
):
    # Verificar usuarios
    sender   = db.query(Models.User).filter(Models.User.id == sender_id).first()
    receiver = db.query(Models.User).filter(Models.User.id == receiver_id).first()
    
    if not sender or not receiver:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Uno de los usuarios no existe")

    # Verificar bloqueos (si el receptor bloqueó al emisor)
    is_blocked = db.query(Models.Block).filter_by(
        blocker_id=receiver_id, blocked_id=sender_id
    ).first()
    
    if is_blocked:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No puedes enviar archivos a este usuario")

    file_url, msg_type = save_file(file)
    
    new_msg = Models.Message(
        sender_id=sender_id,
        receiver_id=receiver_id,
        content=None,
        msg_type=msg_type,
        file_url=file_url,
        file_name=file.filename,
        is_delivered=False,
        is_read=False,
        is_forwarded=False,
    )
    
    db.add(new_msg)
    update_last_seen(sender_id, db)
    db.commit()
    db.refresh(new_msg)
    
    # Inyectamos el username para que el Schema lo reconozca
    new_msg.sender_username = sender.username
    return new_msg

# ── POST /files/group ─ ENVÍO DE ARCHIVO A GRUPO ─────────────────────────
@router.post("/group", response_model=Schemas.GroupMessageResponse)
def send_group_file(
    sender_id: int        = Form(...),
    group_id:  int        = Form(...),
    file:      UploadFile = File(...),
    db:        Session    = Depends(get_db)
):
    sender = db.query(Models.User).filter(Models.User.id == sender_id).first()
    group  = db.query(Models.Group).filter(Models.Group.id == group_id).first()
    
    if not sender: raise HTTPException(404, "Usuario emisor no encontrado")
    if not group:  raise HTTPException(404, "Grupo de destino no encontrado")

    # Verificar membresía
    membership = db.query(Models.GroupMember).filter_by(
        group_id=group_id, user_id=sender_id
    ).first()
    
    if not membership:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No perteneces a este grupo")
    
    if group.admin_only and membership.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo administradores pueden enviar archivos aquí")

    file_url, msg_type = save_file(file)
    
    new_group_msg = Models.GroupMessage(
        sender_id=sender_id,
        group_id=group_id,
        content=None,
        msg_type=msg_type,
        file_url=file_url,
        file_name=file.filename,
        is_forwarded=False,
    )
    
    db.add(new_group_msg)
    update_last_seen(sender_id, db)
    db.commit()
    db.refresh(new_group_msg)
    
    # Datos extras para la respuesta
    new_group_msg.sender_username = sender.username
    return new_group_msg