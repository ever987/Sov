from sqlalchemy import Column, Integer, String, ForeignKey, DateTime, Boolean, Index, UniqueConstraint, Enum, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from Database import Base  # Asegúrate de que tu archivo se llama Database.py con D mayúscula
import enum

# ── ENUM PARA ROLES (Sincronizado con MySQL) ──────────────────────────────
class UserRole(str, enum.Enum):
    admin = "admin"
    vecino = "vecino"

# ── TABLA INTERMEDIA GRUPOS ↔ USUARIOS ────────────────────────────────────
class GroupMember(Base):
    __tablename__ = "group_members"

    user_id   = Column(Integer, ForeignKey("users.id",  ondelete="CASCADE"), primary_key=True)
    group_id  = Column(Integer, ForeignKey("groups.id", ondelete="CASCADE"), primary_key=True)
    role      = Column(String(50), default="member", nullable=False)
    joined_at = Column(DateTime, server_default=func.now())

    user  = relationship("User",  back_populates="group_memberships")
    group = relationship("Group", back_populates="memberships")


# ── USUARIO (Unificado para Gestión de Usuarios y Mensajería) ─────────────
class User(Base):
    __tablename__ = "users"

    id            = Column(Integer, primary_key=True, index=True)
    username      = Column(String(100), unique=True, index=True, nullable=False)
    email         = Column(String(100), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    
    # Campos de Perfil (Sincronizados con Node.js)
    nombre        = Column(String(100), nullable=False)
    foto          = Column(String(255), default="default.png")
    telefono      = Column(String(20), nullable=True)
    direccion     = Column(Text, nullable=True)
    rol           = Column(Enum(UserRole), default=UserRole.vecino)
    
    created_at    = Column(DateTime, server_default=func.now())
    last_seen     = Column(DateTime, nullable=True)

    # Relaciones
    messages_sent     = relationship("Message",      back_populates="sender",   foreign_keys="Message.sender_id")
    messages_received = relationship("Message",      back_populates="receiver", foreign_keys="Message.receiver_id")
    group_memberships = relationship("GroupMember",  back_populates="user")
    group_messages    = relationship("GroupMessage", back_populates="sender")
    blocks_given      = relationship("Block",        back_populates="blocker",  foreign_keys="Block.blocker_id")
    blocks_received   = relationship("Block",        back_populates="blocked",  foreign_keys="Block.blocked_id")
    starred_messages  = relationship("StarredMessage", back_populates="user",    cascade="all, delete")
    reportes          = relationship("Reporte",      back_populates="usuario")


# ── MENSAJE PRIVADO ────────────────────────────────────────────────────────
class Message(Base):
    __tablename__ = "messages"

    id           = Column(Integer, primary_key=True, index=True)
    sender_id    = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    receiver_id  = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    content      = Column(Text, nullable=True)
    msg_type     = Column(String(50), default="text")
    file_url     = Column(String(255), nullable=True)
    file_name    = Column(String(255), nullable=True)
    timestamp    = Column(DateTime, server_default=func.now())
    is_delivered = Column(Boolean, default=False, nullable=False)
    is_read      = Column(Boolean, default=False, nullable=False)
    is_forwarded = Column(Boolean, default=False, nullable=False)

    sender   = relationship("User", foreign_keys=[sender_id],   back_populates="messages_sent")
    receiver = relationship("User", foreign_keys=[receiver_id], back_populates="messages_received")

    __table_args__ = (Index("idx_chat_history", "sender_id", "receiver_id"),)


# ── GRUPO ──────────────────────────────────────────────────────────────────
class Group(Base):
    __tablename__ = "groups"

    id          = Column(Integer, primary_key=True, index=True)
    name        = Column(String(255), nullable=False)
    description = Column(String(255), default="", nullable=True)
    admin_only  = Column(Boolean, default=False, nullable=False)

    memberships = relationship("GroupMember",  back_populates="group", cascade="all, delete")
    messages    = relationship("GroupMessage", back_populates="group", cascade="all, delete")
    pinned      = relationship("PinnedMessage", back_populates="group", cascade="all, delete")

    @property
    def members(self):
        return [m.user for m in self.memberships]


# ── MENSAJE DE GRUPO ───────────────────────────────────────────────────────
class GroupMessage(Base):
    __tablename__ = "group_messages"

    id           = Column(Integer, primary_key=True, index=True)
    sender_id    = Column(Integer, ForeignKey("users.id",  ondelete="CASCADE"), nullable=False)
    group_id     = Column(Integer, ForeignKey("groups.id", ondelete="CASCADE"), nullable=False)
    content      = Column(Text, nullable=True)
    msg_type     = Column(String(50), default="text")
    file_url     = Column(String(255), nullable=True)
    file_name    = Column(String(255), nullable=True)
    timestamp    = Column(DateTime, server_default=func.now())
    is_forwarded = Column(Boolean, default=False, nullable=False)

    sender = relationship("User",  back_populates="group_messages")
    group  = relationship("Group", back_populates="messages")

    __table_args__ = (Index("idx_group_messages", "group_id"),)


# ── BLOQUEO ────────────────────────────────────────────────────────────────
class Block(Base):
    __tablename__ = "blocks"

    blocker_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    blocked_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    created_at = Column(DateTime, server_default=func.now())

    blocker = relationship("User", foreign_keys=[blocker_id], back_populates="blocks_given")
    blocked = relationship("User", foreign_keys=[blocked_id], back_populates="blocks_received")


# ── MENSAJE FIJADO ────────────────────────────────────────────────────────
class PinnedMessage(Base):
    __tablename__ = "pinned_messages"

    id               = Column(Integer, primary_key=True, index=True)
    message_id       = Column(Integer, nullable=False)
    message_type     = Column(String(50), nullable=False) # "private" | "group"
    message_content  = Column(Text, nullable=True)
    pinned_by        = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    pinned_at        = Column(DateTime, server_default=func.now())
    private_user1_id = Column(Integer, nullable=True)
    private_user2_id = Column(Integer, nullable=True)
    group_id         = Column(Integer, ForeignKey("groups.id", ondelete="CASCADE"), nullable=True)

    group = relationship("Group", back_populates="pinned")


# ── MENSAJE DESTACADO ─────────────────────────────────────────────────────
class StarredMessage(Base):
    __tablename__ = "starred_messages"

    id           = Column(Integer, primary_key=True, index=True)
    user_id      = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    message_id   = Column(Integer, nullable=False)
    message_type = Column(String(50), nullable=False) # "private" | "group"
    starred_at   = Column(DateTime, server_default=func.now())

    user = relationship("User", back_populates="starred_messages")

    __table_args__ = (
        UniqueConstraint("user_id", "message_id", "message_type", name="uq_starred"),
    )


# ── TABLA DE REPORTES (API VECINAL) ───────────────────────────────────────
class Reporte(Base):
    __tablename__ = "reportes"

    id              = Column(Integer, primary_key=True, index=True)
    usuario_id      = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    nombre_reporte  = Column(String(250), nullable=False)
    descripcion     = Column(Text, nullable=False)
    estatus         = Column(String(50), default="pendiente")
    fecha_creacion  = Column(DateTime, server_default=func.now())

    usuario = relationship("User", back_populates="reportes")