from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

# 1. Cambiamos la URL de SQLite a MySQL
# Estructura: mysql+mysqlconnector://usuario:password@host:puerto/nombre_bd
# Usamos el puerto 3307 que definiste en tu servicio de Node.js
SQLALCHEMY_DATABASE_URL = "mysql+mysqlconnector://root:everzon200406@localhost:3307/sov"

# 2. Creamos el engine para MySQL
# Eliminamos 'check_same_thread' ya que es exclusivo de SQLite
# Añadimos pool_recycle para evitar errores de 'MySQL connection point away'
engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    pool_recycle=3600,
    pool_pre_ping=True
)

# 3. Configuración de la sesión
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# 4. Base para los modelos
Base = declarative_base()

# Dependencia para obtener la base de datos en las rutas de FastAPI
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()