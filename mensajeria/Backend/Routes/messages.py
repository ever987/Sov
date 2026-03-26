from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy.sql import func
from typing import List, Optional
from datetime import datetime, timezone
from Database import get_db
import Models, Schemas

router = APIRouter(prefix="/messages", tags=["Mensajes"])

# ⚠️  ORDEN: rutas literales ANTES que dinámicas

# ── HELPERS ───────────────────────────────────────────────────────────────
def is_blocked(blocker_id: int, blocked_id: int, db: Session) -> bool:
    return db.query(Models.Block).filter_by(
        blocker_id=blocker_id, blocked_id=blocked_id
    ).first() is not None

def update_last_seen(user_id: int, db: Session):
    """Actualiza last_seen del usuario al momento actual."""
    db.query(Models.User).filter(Models.User.id == user_id).update(
        {"last_seen": func.now()}, synchronize_session=False
    )

def msg_response(m, sender) -> Schemas.MessageResponse:
    return Schemas.MessageResponse(
        id=m.id,
        sender_id=sender.id,
        sender_username=sender.username,
        receiver_id=m.receiver_id,
        content=m.content,
        msg_type=m.msg_type or "text",
        file_url=m.file_url,
        file_name=m.file_name,
        timestamp=m.timestamp,
        is_delivered=m.is_delivered or False,
        is_read=m.is_read or False,
        is_forwarded=m.is_forwarded or False,
    )

def grp_response(m) -> Schemas.GroupMessageResponse:
    return Schemas.GroupMessageResponse(
        id=m.id,
        sender_id=m.sender.id,
        sender_username=m.sender.username,
        group_id=m.group_id,
        content=m.content,
        msg_type=m.msg_type or "text",
        file_url=m.file_url,
        file_name=m.file_name,
        timestamp=m.timestamp,
        is_forwarded=m.is_forwarded or False,
    )


# ══════════════════════════════════════════════════════════════════════════
# MENSAJES PRIVADOS
# ══════════════════════════════════════════════════════════════════════════

# ── POST /messages/ — enviar privado ─────────────────────────────────────
@router.post("/", response_model=Schemas.MessageResponse)
def send_message(data: Schemas.MessageCreate, db: Session = Depends(get_db)):
    sender   = db.query(Models.User).filter(Models.User.id == data.sender_id).first()
    receiver = db.query(Models.User).filter(Models.User.id == data.receiver_id).first()
    if not sender or not receiver:
        raise HTTPException(404, "Usuario no encontrado")
    if is_blocked(data.receiver_id, data.sender_id, db):
        raise HTTPException(403, "No puedes enviar mensajes a este usuario")
    if is_blocked(data.sender_id, data.receiver_id, db):
        raise HTTPException(403, "Has bloqueado a este usuario")

    msg = Models.Message(
        sender_id=data.sender_id,
        receiver_id=data.receiver_id,
        content=data.content,
        msg_type="text",
        is_delivered=False,
        is_read=False,
        is_forwarded=data.is_forwarded or False,
    )
    db.add(msg)
    update_last_seen(data.sender_id, db)
    db.commit()
    db.refresh(msg)
    return msg_response(msg, sender)


# ── POST /messages/read/{sender_id}/{receiver_id} — marcar como leídos ───
@router.post("/read/{sender_id}/{receiver_id}")
def mark_as_read(sender_id: int, receiver_id: int, db: Session = Depends(get_db)):
    """
    El receiver_id abre el chat → marca todos los mensajes del sender como leídos.
    También marca is_delivered=True en el mismo paso.
    """
    msgs = (db.query(Models.Message)
              .filter(
                  Models.Message.sender_id   == sender_id,
                  Models.Message.receiver_id == receiver_id,
              ).all())
    count = 0
    for m in msgs:
        if not m.is_delivered:
            m.is_delivered = True
            count += 1
        if not m.is_read:
            m.is_read = True
            count += 1
    # Actualizar last_seen del receptor
    update_last_seen(receiver_id, db)
    db.commit()
    return {"read": count}


# ── POST /messages/delivered/{sender_id}/{receiver_id} — marcar entregados
@router.post("/delivered/{sender_id}/{receiver_id}")
def mark_as_delivered(sender_id: int, receiver_id: int, db: Session = Depends(get_db)):
    """
    Cuando el receiver_id está conectado y recibe mensajes nuevos (sin abrirlos).
    Marca is_delivered=True pero NO is_read.
    """
    updated = (db.query(Models.Message)
                 .filter(
                     Models.Message.sender_id    == sender_id,
                     Models.Message.receiver_id  == receiver_id,
                     Models.Message.is_delivered == False,
                 ).all())
    for m in updated:
        m.is_delivered = True
    update_last_seen(receiver_id, db)
    db.commit()
    return {"delivered": len(updated)}



# ── DELETE /messages/del-private/{msg_id} ────────────────────────────────
@router.delete("/del-private/{msg_id}")
def delete_private_message(msg_id: int, user_id: int, scope: str = "me",
                            db: Session = Depends(get_db)):
    msg = db.query(Models.Message).filter(Models.Message.id == msg_id).first()
    if not msg: raise HTTPException(404, "Mensaje no encontrado")
    if scope == "all":
        if msg.sender_id != user_id:
            raise HTTPException(403, "Solo el autor puede eliminar para todos")
        db.delete(msg); db.commit()
        return {"deleted": "all", "msg_id": msg_id}
    else:
        hide = Models.HiddenMessage(user_id=user_id, message_id=msg_id, message_type="private")
        db.merge(hide); db.commit()
        return {"deleted": "me", "msg_id": msg_id}


# ── DELETE /messages/conversation/{user1}/{user2} ─────────────────────────
@router.delete("/conversation/{user1}/{user2}")
def delete_conversation(user1: int, user2: int, db: Session = Depends(get_db)):
    deleted = (db.query(Models.Message)
                 .filter(
                     ((Models.Message.sender_id == user1) & (Models.Message.receiver_id == user2)) |
                     ((Models.Message.sender_id == user2) & (Models.Message.receiver_id == user1))
                 ).delete())
    db.commit()
    return {"message": f"Se eliminaron {deleted} mensajes"}


# ══════════════════════════════════════════════════════════════════════════
# MENSAJES DE GRUPO
# ══════════════════════════════════════════════════════════════════════════

# ── POST /messages/group ──────────────────────────────────────────────────
@router.post("/group", response_model=Schemas.GroupMessageResponse)
def send_group_message(data: Schemas.GroupMessageCreate, db: Session = Depends(get_db)):
    sender = db.query(Models.User).filter(Models.User.id == data.sender_id).first()
    group  = db.query(Models.Group).filter(Models.Group.id == data.group_id).first()
    if not sender: raise HTTPException(404, "Usuario no encontrado")
    if not group:  raise HTTPException(404, "Grupo no encontrado")

    membership = db.query(Models.GroupMember).filter_by(
        group_id=data.group_id, user_id=data.sender_id
    ).first()
    if not membership:
        raise HTTPException(403, "No eres miembro de este grupo")
    if group.admin_only and membership.role != "admin":
        raise HTTPException(403, "Solo los administradores pueden escribir en este grupo")

    msg = Models.GroupMessage(
        sender_id=data.sender_id,
        group_id=data.group_id,
        content=data.content,
        msg_type="text",
        is_forwarded=data.is_forwarded or False,
    )
    db.add(msg)
    update_last_seen(data.sender_id, db)
    db.commit()
    db.refresh(msg)
    return grp_response(msg)


# ── GET /messages/group/{group_id} ───────────────────────────────────────
@router.get("/group/{group_id}", response_model=List[Schemas.GroupMessageResponse])
def get_group_messages(group_id: int, user_id: Optional[int] = None, db: Session = Depends(get_db)):
    group = db.query(Models.Group).filter(Models.Group.id == group_id).first()
    if not group: raise HTTPException(404, "Grupo no encontrado")

    hidden_ids = set()
    if user_id:
        hidden_ids = {h.message_id for h in
                      db.query(Models.HiddenMessage).filter_by(user_id=user_id, message_type="group").all()}

    msgs = (db.query(Models.GroupMessage)
              .filter(Models.GroupMessage.group_id == group_id)
              .order_by(Models.GroupMessage.timestamp).all())
    return [grp_response(m) for m in msgs if m.id not in hidden_ids]


# ── DELETE /messages/group/{group_id} — borrar todo ──────────────────────
@router.delete("/group/{group_id}")
def delete_group_chat(group_id: int, db: Session = Depends(get_db)):
    group = db.query(Models.Group).filter(Models.Group.id == group_id).first()
    if not group: raise HTTPException(404, "Grupo no encontrado")
    deleted = db.query(Models.GroupMessage).filter(Models.GroupMessage.group_id == group_id).delete()
    db.commit()
    return {"message": f"Se eliminaron {deleted} mensajes"}


# ── DELETE /messages/del-group/{msg_id} ──────────────────────────────────
@router.delete("/del-group/{msg_id}")
def delete_group_message(msg_id: int, user_id: int, scope: str = "me",
                         db: Session = Depends(get_db)):
    msg = db.query(Models.GroupMessage).filter(Models.GroupMessage.id == msg_id).first()
    if not msg: raise HTTPException(404, "Mensaje no encontrado")
    if scope == "all":
        if msg.sender_id != user_id:
            raise HTTPException(403, "Solo el autor puede eliminar para todos")
        db.delete(msg); db.commit()
        return {"deleted": "all", "msg_id": msg_id}
    else:
        hide = Models.HiddenMessage(user_id=user_id, message_id=msg_id, message_type="group")
        db.merge(hide); db.commit()
        return {"deleted": "me", "msg_id": msg_id}


# ══════════════════════════════════════════════════════════════════════════
# MENSAJES FIJADOS
# ══════════════════════════════════════════════════════════════════════════

# ── POST /messages/pin/private — fijar en chat privado ────────────────────
@router.post("/pin/private", response_model=Schemas.PinnedResponse)
def pin_private(data: Schemas.PinPrivateRequest, db: Session = Depends(get_db)):
    u1 = min(data.user1_id, data.user2_id)
    u2 = max(data.user1_id, data.user2_id)
    # Eliminar pin anterior del mismo chat
    db.query(Models.PinnedMessage).filter(
        Models.PinnedMessage.private_user1_id == u1,
        Models.PinnedMessage.private_user2_id == u2,
        Models.PinnedMessage.message_type == "private",
    ).delete()
    pin = Models.PinnedMessage(
        message_id=data.message_id,
        message_type="private",
        message_content=data.message_content,
        pinned_by=data.pinned_by,
        private_user1_id=u1,
        private_user2_id=u2,
    )
    db.add(pin); db.commit(); db.refresh(pin)
    return pin


# ── DELETE /messages/pin/private — desfijar en chat privado ──────────────
@router.delete("/pin/private")
def unpin_private(user1_id: int, user2_id: int, db: Session = Depends(get_db)):
    u1 = min(user1_id, user2_id)
    u2 = max(user1_id, user2_id)
    deleted = db.query(Models.PinnedMessage).filter(
        Models.PinnedMessage.private_user1_id == u1,
        Models.PinnedMessage.private_user2_id == u2,
        Models.PinnedMessage.message_type == "private",
    ).delete()
    db.commit()
    return {"unpinned": deleted > 0}


# ── GET /messages/pin/private — obtener pin de chat privado ──────────────
@router.get("/pin/private", response_model=Schemas.PinnedResponse | None)
def get_pin_private(user1_id: int, user2_id: int, db: Session = Depends(get_db)):
    u1 = min(user1_id, user2_id)
    u2 = max(user1_id, user2_id)
    return db.query(Models.PinnedMessage).filter(
        Models.PinnedMessage.private_user1_id == u1,
        Models.PinnedMessage.private_user2_id == u2,
        Models.PinnedMessage.message_type == "private",
    ).first()


# ── POST /messages/pin/group/{group_id} — fijar en grupo ─────────────────
@router.post("/pin/group/{group_id}", response_model=Schemas.PinnedResponse)
def pin_group(group_id: int, data: Schemas.PinGroupRequest, db: Session = Depends(get_db)):
    # Cualquier miembro puede fijar mensajes
    m = db.query(Models.GroupMember).filter_by(group_id=group_id, user_id=data.pinned_by).first()
    if not m:
        raise HTTPException(403, "No eres miembro de este grupo")
    # Eliminar pin anterior
    db.query(Models.PinnedMessage).filter(
        Models.PinnedMessage.group_id == group_id,
        Models.PinnedMessage.message_type == "group",
    ).delete()
    pin = Models.PinnedMessage(
        message_id=data.message_id,
        message_type="group",
        message_content=data.message_content,
        pinned_by=data.pinned_by,
        group_id=group_id,
    )
    db.add(pin); db.commit(); db.refresh(pin)
    return pin


# ── DELETE /messages/pin/group/{group_id} — desfijar en grupo ────────────
@router.delete("/pin/group/{group_id}")
def unpin_group(group_id: int, user_id: int, db: Session = Depends(get_db)):
    # Cualquier miembro puede desfijar (no solo admins)
    m = db.query(Models.GroupMember).filter_by(group_id=group_id, user_id=user_id).first()
    if not m:
        raise HTTPException(403, "No eres miembro de este grupo")
    deleted = db.query(Models.PinnedMessage).filter(
        Models.PinnedMessage.group_id == group_id,
        Models.PinnedMessage.message_type == "group",
    ).delete()
    db.commit()
    return {"unpinned": deleted > 0}


# ── GET /messages/pin/group/{group_id} — obtener pin de grupo ────────────
@router.get("/pin/group/{group_id}", response_model=Schemas.PinnedResponse | None)
def get_pin_group(group_id: int, db: Session = Depends(get_db)):
    return db.query(Models.PinnedMessage).filter(
        Models.PinnedMessage.group_id == group_id,
        Models.PinnedMessage.message_type == "group",
    ).first()


# ══════════════════════════════════════════════════════════════════════════
# MENSAJES DESTACADOS (starred)
# ══════════════════════════════════════════════════════════════════════════

# ── POST /messages/star — destacar mensaje ────────────────────────────────
@router.post("/star", response_model=Schemas.StarredResponse)
def star_message(data: Schemas.StarRequest, db: Session = Depends(get_db)):
    existing = db.query(Models.StarredMessage).filter_by(
        user_id=data.user_id,
        message_id=data.message_id,
        message_type=data.message_type,
    ).first()
    if existing:
        return existing
    star = Models.StarredMessage(
        user_id=data.user_id,
        message_id=data.message_id,
        message_type=data.message_type,
    )
    db.add(star); db.commit(); db.refresh(star)
    return star


# ── DELETE /messages/star — quitar destacado ──────────────────────────────
@router.delete("/star")
def unstar_message(user_id: int, message_id: int, message_type: str,
                   db: Session = Depends(get_db)):
    deleted = db.query(Models.StarredMessage).filter_by(
        user_id=user_id,
        message_id=message_id,
        message_type=message_type,
    ).delete()
    db.commit()
    return {"unstarred": deleted > 0}


# ── GET /messages/star/{user_id} — listar destacados del usuario ──────────
@router.get("/star/{user_id}", response_model=List[Schemas.StarredResponse])
def get_starred(user_id: int, db: Session = Depends(get_db)):
    return db.query(Models.StarredMessage).filter_by(user_id=user_id).all()


# ── GET /messages/{user1}/{user2} — historial privado (AL FINAL: evita conflicto con rutas literales)
@router.get("/{user1}/{user2}", response_model=List[Schemas.MessageResponse])
def get_conversation(user1: int, user2: int, db: Session = Depends(get_db)):
    hidden_ids = {h.message_id for h in
                  db.query(Models.HiddenMessage).filter_by(user_id=user1, message_type="private").all()}
    msgs = (db.query(Models.Message)
              .filter(
                  ((Models.Message.sender_id == user1) & (Models.Message.receiver_id == user2)) |
                  ((Models.Message.sender_id == user2) & (Models.Message.receiver_id == user1))
              )
              .order_by(Models.Message.timestamp).all())
    # Marcar como entregados los mensajes recibidos por user1
    changed = False
    for m in msgs:
        if m.receiver_id == user1 and not m.is_delivered:
            m.is_delivered = True
            changed = True
    if changed:
        db.commit()
    return [msg_response(m, m.sender) for m in msgs if m.id not in hidden_ids]