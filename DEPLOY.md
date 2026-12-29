# Guía de Despliegue en Dokploy (vía GitHub)

Esta guía explica cómo desplegar **CholoBarber** en **Dokploy** conectado directamente a tu repositorio de **GitHub**.

---

## Opción 1: Application con Dockerfile (Recomendada)

Dokploy construye la imagen directamente desde el [`Dockerfile`](Dockerfile) incluido (`output: 'standalone'`) y gestiona el proxy SSL (Traefik) automáticamente.

### 1. Crear el servicio en Dokploy
1. Entra a tu panel de **Dokploy** → selecciona o crea un **Project**.
2. Crea un nuevo servicio de tipo **Application**.
3. En **Provider / Source**, selecciona **GitHub**:
   - Conecta tu repositorio y selecciona la rama (ej. `main`).
   - En **Build Type**, selecciona **Dockerfile** (ruta: `Dockerfile`).
   - Activa **Auto Deploy** si deseas que cada `git push` redespliegue automáticamente.

### 2. Configurar Variables de Entorno y Build Args
En la pestaña **Environment** de Dokploy:

> [!IMPORTANT]
> Las variables `NEXT_PUBLIC_*` se incrustan en el cliente durante `npm run build`. Asegúrate de habilitar **"Build-time / Build Args"** (o agregarlas también en **Build Arguments** si tu versión de Dokploy los separa) antes del primer deploy.

| Variable | Requerida | Uso |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ Sí (Build + Runtime) | URL de tu proyecto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ Sí (Build + Runtime) | Anon/Publishable Key de Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ Sí (Runtime) | Service Role Key real de Supabase |
| `N8N_WEBHOOK_URL` | Opcional (Runtime) | Webhook del agente IA para `/api/voice-agent` |
| `OPENAI_API_KEY` | Opcional (Runtime) | Integración OpenAI / n8n |
| `WHATSAPP_API_TOKEN` | Opcional (Runtime) | WhatsApp Business API |
| `WHATSAPP_PHONE_NUMBER_ID` | Opcional (Runtime) | ID de teléfono WhatsApp |
| `NEXT_PUBLIC_GA_ID` | Opcional (Build) | Google Analytics |

### 3. Dominio, Puerto y SSL (HTTPS)
1. Ve a la pestaña **Domains** en Dokploy.
2. Agrega tu dominio (ej. `app.cholobarbershop.com`).
3. **Container Port:** `3001`.
4. **HTTPS / Certificate:** Activa **Let's Encrypt** (`HTTPS`).
   - *Nota:* HTTPS es **obligatorio** en producción para que Chrome / PWA en la tablet habiliten el **micrófono Bluetooth y comandos de voz**.

### 4. Healthcheck
El [`Dockerfile`](Dockerfile) ya incluye `HEALTHCHECK` contra `http://127.0.0.1:3001/api/health`, y la ruta [`/api/health`](src/app/api/health/route.ts) responde `200 OK` con `{ "status": "ok" }`.

---

## Opción 2: Docker Compose en Dokploy

Si prefieres usar el archivo [`docker-compose.yml`](docker-compose.yml):
1. Crea un servicio tipo **Compose** en Dokploy conectado a GitHub (`Compose Path: ./docker-compose.yml`).
2. Agrega las mismas variables de la tabla anterior en la pestaña **Environment** de Dokploy (ya no depende de `.env.local`).
3. En **Domains**, apunta tu dominio con **HTTPS (Let's Encrypt)** al servicio `app` en el puerto `3001`.

---

## Conectar la Tablet Android al dominio en producción

Una vez desplegado en Dokploy con HTTPS, puedes abrir el tablero kiosco en tu **Lenovo TB-8505F** por ADB sin cable USB permanente:

```powershell
.\scripts\adb-tablet.ps1 -Url "https://tu-dominio.com/tablet/tablero" -SkipReverse
```
