# Calendario privado

Aplicación web estática de calendario con cuentas locales separadas por usuario y navegador.

## Uso

Abre `index.html` directamente o inicia un servidor local:

```bash
python3 -m http.server 4173
```

Después visita `http://localhost:4173`.

En una primera visita se abre automáticamente un calendario de invitado; también puedes crear una cuenta local. La sesión y los calendarios permanecen en `localStorage` del navegador actual para que puedas volver a entrar. No se comparten entre navegadores ni perfiles y no existe sincronización en la nube.