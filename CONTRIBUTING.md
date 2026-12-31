# Contribuir a vela-mcp

¡Gracias por tu interés! Antes de enviar cambios:

1. Lee [AGENTS.md](AGENTS.md) (comandos y reglas) y la documentación en [docs/](docs/README.md).
2. Corre `pnpm typecheck`, `pnpm build`, `pnpm test` y `pnpm smoke` (con el servidor en marcha).
3. Commits pequeños y descriptivos; describe en el PR qué cambia y cómo lo probaste.

## Licencia de las contribuciones

vela-mcp se distribuye bajo AGPL-3.0-or-later y su autor ofrece también licencias comerciales
(ver [COMMERCIAL.md](COMMERCIAL.md)). Para poder mantener ese modelo, al enviar una contribución
(pull request, parche o similar) aceptas que:

- La contribución es obra tuya o tienes derecho a enviarla.
- Se publica bajo AGPL-3.0-or-later.
- Otorgas a Enrique Fernández Mora una licencia perpetua, mundial, no exclusiva, gratuita e
  irrevocable para usar, modificar, sublicenciar y distribuir tu contribución, también bajo otras
  licencias, incluidas licencias comerciales.

Indícalo agregando esta línea al final de cada commit (`git commit -s`):

```
Signed-off-by: Tu Nombre <tu-correo>
```

Si no estás de acuerdo con estos términos, abre un issue para conversarlo antes de enviar código.
