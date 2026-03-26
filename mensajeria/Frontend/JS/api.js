const API_URL = "http://127.0.0.1:8000";

/* ============================
    📩 ENVIAR MENSAJE PRIVADO
============================ */
async function sendMessage(receiverId, content) {
    const senderId = localStorage.getItem("user_id");

    if (!senderId) {
        alert("Tu sesión ha expirado");
        window.location.href = "index.html";
        return null;
    }

    if (!receiverId || !content.trim()) {
        alert("Mensaje vacío");
        return null;
    }

    const response = await fetch(`${API_URL}/messages/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            sender_id: Number(senderId),
            receiver_id: Number(receiverId),
            content: content.trim(),
            msg_type: "text", // 🟢 Agregado para cumplir con el Schema
            is_forwarded: false
        })
    });

    if (!response.ok) {
        const error = await response.json();
        console.error(error);
        throw new Error(error.detail || "Error al enviar mensaje");
    }

    return await response.json();
}

/* ============================
    📥 OBTENER MENSAJES PRIVADOS
============================ */
async function fetchMessages(otherUserId) {
    const myId = localStorage.getItem("user_id");
    // 🟢 La ruta coincide con: @router.get("/{user1_id}/{user2_id}") en messages.py
    const response = await fetch(`${API_URL}/messages/${myId}/${otherUserId}`);

    if (!response.ok) {
        throw new Error("Error al obtener mensajes");
    }

    return await response.json();
}

/* ============================
    👥 CREAR GRUPO
============================ */
async function createGroup(name, memberIds, description = "") {
    const response = await fetch(`${API_URL}/groups/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
            name, 
            member_ids: memberIds,
            description: description 
        })
    });

    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "Error al crear grupo");
    }

    return await response.json();
}

/* ============================
    📤 ENVIAR MENSAJE A GRUPO
============================ */
async function sendGroupMessage(groupId, content) {
    const senderId = Number(localStorage.getItem("user_id"));

    // 🔴 CORRECCIÓN: La ruta en groups.py es /groups/message
    const response = await fetch(`${API_URL}/groups/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            sender_id: senderId,
            group_id: groupId,
            content: content.trim(),
            msg_type: "text", // 🟢 Requerido por el backend
            is_forwarded: false
        })
    });

    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.detail || "Error al enviar mensaje de grupo");
    }

    return await response.json();
}

/* ============================
    📥 OBTENER MENSAJES DE GRUPO
============================ */
async function fetchGroupMessages(groupId) {
    // 🔴 Asegúrate de que esta ruta exista en tu groups.py o messages.py
    // Según lo que armamos, debería estar en /groups/{group_id}/messages o similar
    const response = await fetch(`${API_URL}/groups/${groupId}/messages`);

    if (!response.ok) {
        throw new Error("Error al obtener mensajes del grupo");
    }

    return await response.json();
}