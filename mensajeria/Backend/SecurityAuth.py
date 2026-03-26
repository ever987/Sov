from passlib.context import CryptContext

# 1. Configuración del contexto de encriptación
# Usamos bcrypt, que es el estándar de la industria y el mismo que usa Node.js
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

def get_password_hash(password: str) -> str:
    """
    Recibe una contraseña en texto plano y retorna el hash encriptado.
    Este es el valor que debes guardar en la columna 'password_hash'.
    """
    return pwd_context.hash(password)

def verify_password(plain_password: str, hashed_password: str) -> bool:
    """
    Compara una contraseña escrita por el usuario (texto plano) 
    con el hash almacenado en la base de datos.
    Retorna True si coinciden, False si no.
    """
    return pwd_context.verify(plain_password, hashed_password)

# --- EJEMPLO DE USO (Opcional, para pruebas) ---
if __name__ == "__main__":
    clave_original = "everzon200406"
    
    # Encriptar
    hash_generado = get_password_hash(clave_original)
    print(f"Hash para la DB: {hash_generado}")
    
    # Verificar
    es_valida = verify_password("everzon200406", hash_generado)
    print(f"¿La contraseña coincide?: {es_valida}")