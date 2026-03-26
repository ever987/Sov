import sys
import json

def ejecutar():
    try:
        datos_json = sys.argv[1]
        evento = json.loads(datos_json)
        
        print(f"Procesado de manera exitosa: El evento '{evento['titulo']}' ha sido capturado por Python.")
        
    except Exception as e:
        print(f"Error en el servidor: {str(e)}")

if __name__ == "__main__":
    ejecutar()