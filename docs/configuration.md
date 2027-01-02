# Configuración

Variables de entorno (ver [.env.example](../.env.example)). Los scripts cargan `.env` si existe.

| Variable | Por defecto | Para qué sirve |
|---|---|---|
| `PORT` | `3100` | Puerto HTTP |
| `HOST` | `127.0.0.1` | Interfaz de escucha. Fuera de loopback exige `MCP_AUTH_TOKEN` |
| `MCP_AUTH_TOKEN` | vacío | Token Bearer para `/mcp` (comparación en tiempo constante) |
| `ALLOWED_HOSTS`, `ALLOWED_ORIGINS` | vacío | Host y Origin extra permitidos, separados por comas |
| `MAX_BODY_BYTES` | `10485760` | Tamaño máximo de cada petición |
| `VELA_DATA_DIR` | `./data/user` | Carpeta (ignorada por git) donde se guardan los temas e indicadores propios, con escritura atómica. Se combinan con `data/defaults/` al arrancar |
| `THEMES_PATH`, `INDICATORS_PATH` | vacío | Opcional (heredado): ruta explícita de cada archivo del usuario; tiene prioridad sobre `VELA_DATA_DIR` |
| `ENABLE_SCREENSHOTS` | `false` | Activa PNG/JPG con Chrome |
| `PUPPETEER_EXECUTABLE_PATH` | vacío | Ruta a Chrome o Chromium |
| `PUPPETEER_TIMEOUT` | `30000` | Tiempo máximo de captura, en ms |
| `PUPPETEER_NO_SANDBOX` | `false` | Desactiva el sandbox de Chrome (solo si falla al arrancar, p. ej. como root) |
| `PUPPETEER_MAX_CONCURRENT` | `2` | Capturas simultáneas |
| `STORAGE_BACKEND` | `local` | `local`, `s3`, `r2` o `gcs` |
| `STORAGE_PATH` | `./charts` | Carpeta de imágenes en modo `local` |
| `STORAGE_URL_EXPIRES_IN` | `3600` | Vigencia (s) de las URL firmadas |
| `S3_*`, `AWS_*`, `R2_*`, `GCS_*` | vacío | Credenciales y destino de cada backend |

Las claves `AWS_*` de `.env.example` son claves de ejemplo del Garage local (las mismas que importa `scripts/garage-init.sh`). No son secretos. Para S3 o R2 reales usa las tuyas en `.env`, que no se versiona.

Las imágenes se guardan como `charts/<uuid>.png|jpg`. Si hay `*_PUBLIC_URL`, `imageUrl` apunta a esa URL (el bucket debe permitir lectura anónima); si no, es una URL firmada que caduca.
