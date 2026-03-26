from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List
from Database import get_db
import Models, Schemas

router = APIRouter(prefix="/groups", tags=["Grupos"])


def get_group_or_404(group_id: int, db: Session) -> Models.Group:
    g = db.query(Models.Group).filter(Models.Group.id == group_id).first()
    if not g:
        raise HTTPException(404, "Grupo no encontrado")
    return g

def get_membership(group_id: int, user_id: int, db: Session):
    return db.query(Models.GroupMember).filter_by(group_id=group_id, user_id=user_id).first()

def build_group_response(group: Models.Group) -> Schemas.GroupResponse:
    members_with_role = [
        Schemas.MemberWithRole(
            id=m.user.id, username=m.user.username, email=m.user.email,
            created_at=m.user.created_at, role=m.role
        ) for m in group.memberships
    ]
    return Schemas.GroupResponse(
        id=group.id, name=group.name,
        description=group.description or "",
        admin_only=group.admin_only,
        members=members_with_role
    )


# ── POST /groups/ — crear ──────────────────────────────────────────────────
@router.post("/", response_model=Schemas.GroupResponse)
def create_group(data: Schemas.GroupCreate, db: Session = Depends(get_db)):
    if not data.member_ids:
        raise HTTPException(400, "Se necesita al menos un miembro")
    users = db.query(Models.User).filter(Models.User.id.in_(data.member_ids)).all()
    if not users:
        raise HTTPException(404, "No se encontraron usuarios")

    group = Models.Group(name=data.name, description=data.description or "", admin_only=False)
    db.add(group); db.flush()

    creator_id = data.member_ids[0]
    for user in users:
        role = "admin" if user.id == creator_id else "member"
        db.add(Models.GroupMember(user_id=user.id, group_id=group.id, role=role))

    db.commit(); db.refresh(group)
    return build_group_response(group)


# ── GET /groups/ — listar ──────────────────────────────────────────────────
@router.get("/", response_model=List[Schemas.GroupResponse])
def get_all_groups(db: Session = Depends(get_db)):
    return [build_group_response(g) for g in db.query(Models.Group).all()]


# ── GET /groups/{id} — detalle ─────────────────────────────────────────────
@router.get("/{group_id}", response_model=Schemas.GroupResponse)
def get_group(group_id: int, db: Session = Depends(get_db)):
    return build_group_response(get_group_or_404(group_id, db))


# ── DELETE /groups/{id} — eliminar grupo completo ─────────────────────────
@router.delete("/{group_id}")
def delete_group(group_id: int, user_id: int, db: Session = Depends(get_db)):
    group = get_group_or_404(group_id, db)
    m = get_membership(group_id, user_id, db)
    if not m or m.role != "admin":
        raise HTTPException(403, "Solo los administradores pueden eliminar el grupo")
    db.delete(group); db.commit()
    return {"message": f"Grupo '{group.name}' eliminado"}


# ── PATCH /groups/{id}/description — editar descripción ───────────────────
@router.patch("/{group_id}/description")
def update_description(group_id: int, user_id: int, data: Schemas.UpdateGroupRequest,
                       db: Session = Depends(get_db)):
    group = get_group_or_404(group_id, db)
    m = get_membership(group_id, user_id, db)
    if not m or m.role != "admin":
        raise HTTPException(403, "Solo los administradores pueden editar la descripción")
    group.description = data.description
    db.commit()
    return {"message": "Descripción actualizada", "description": group.description}


# ── POST /groups/{id}/add-members ─────────────────────────────────────────
@router.post("/{group_id}/add-members")
def add_members(group_id: int, data: Schemas.AddMembersRequest, db: Session = Depends(get_db)):
    group = get_group_or_404(group_id, db)
    users = db.query(Models.User).filter(Models.User.id.in_(data.member_ids)).all()
    if not users:
        raise HTTPException(404, "Ningún usuario encontrado")
    added, already = [], []
    for user in users:
        if get_membership(group_id, user.id, db):
            already.append(user.username)
        else:
            db.add(Models.GroupMember(user_id=user.id, group_id=group_id, role="member"))
            added.append(user.username)
    db.commit()
    return {"message": f"Operación completada en '{group.name}'",
            "added": added, "already_members": already}


# ── DELETE /groups/{id}/remove-member ─────────────────────────────────────
@router.delete("/{group_id}/remove-member")
def remove_member(group_id: int, data: Schemas.RemoveMemberRequest, db: Session = Depends(get_db)):
    group = get_group_or_404(group_id, db)
    m = get_membership(group_id, data.user_id, db)
    if not m:
        raise HTTPException(400, "El usuario no pertenece al grupo")
    db.delete(m); db.commit()
    return {"message": f"Usuario eliminado del grupo '{group.name}'"}


# ── POST /groups/{id}/set-role ────────────────────────────────────────────
@router.post("/{group_id}/set-role")
def set_role(group_id: int, data: Schemas.SetRoleRequest, db: Session = Depends(get_db)):
    if data.role not in ("admin", "member"):
        raise HTTPException(400, "Rol inválido")
    get_group_or_404(group_id, db)
    m = get_membership(group_id, data.user_id, db)
    if not m:
        raise HTTPException(404, "El usuario no es miembro del grupo")
    m.role = data.role; db.commit()
    return {"message": f"Rol actualizado a '{data.role}'"}


# ── POST /groups/{id}/set-admin-only ──────────────────────────────────────
@router.post("/{group_id}/set-admin-only")
def set_admin_only(group_id: int, data: Schemas.SetAdminOnlyRequest, db: Session = Depends(get_db)):
    group = get_group_or_404(group_id, db)
    group.admin_only = data.admin_only
    db.commit()
    return {"message": "Modo actualizado", "admin_only": group.admin_only}


# ── POST /groups/{id}/join/{user_id} ──────────────────────────────────────
@router.post("/{group_id}/join/{user_id}")
def join_group(group_id: int, user_id: int, db: Session = Depends(get_db)):
    group = get_group_or_404(group_id, db)
    user  = db.query(Models.User).filter(Models.User.id == user_id).first()
    if not user: raise HTTPException(404, "Usuario no encontrado")
    if get_membership(group_id, user_id, db):
        return {"message": "Ya eres miembro"}
    db.add(Models.GroupMember(user_id=user_id, group_id=group_id, role="member"))
    db.commit()
    return {"message": f"{user.username} se unió a {group.name}"}


# ── DELETE /groups/{id}/leave/{user_id} ───────────────────────────────────
@router.delete("/{group_id}/leave/{user_id}")
def leave_group(group_id: int, user_id: int, db: Session = Depends(get_db)):
    get_group_or_404(group_id, db)
    m = get_membership(group_id, user_id, db)
    if not m: raise HTTPException(400, "No perteneces a este grupo")
    db.delete(m); db.commit()
    return {"message": "Saliste del grupo"}