<div align="center">

<img src="assets/logo.png" alt="Logo de CheAnota" width="96" height="96" />

# CheAnota

App full-stack en .NET 10, PostgreSQL (Supabase) y React para capturar notas, tareas y links en un solo inbox.<br/>
Aplica reglas propias, extrae metadatos de URLs (anti-SSRF), clasifica con Gemini vía <code>IChatClient</code> y envía recordatorios diarios por usuario vía Telegram o Discord.

<br/>

![.NET 10](https://img.shields.io/badge/.NET-10.0-512BD4?style=flat-square&logo=dotnet&logoColor=white&labelColor=111419)
![React](https://img.shields.io/badge/React-TypeScript%20%2B%20Vite-0EA5E9?style=flat-square&logo=react&logoColor=white&labelColor=111419)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-16A34A?style=flat-square&logo=supabase&logoColor=1FD666&labelColor=111419)
![Tests](https://img.shields.io/badge/xUnit-73%20tests-16A34A?style=flat-square&labelColor=111419)
![Vercel](https://img.shields.io/badge/Deploy-Vercel-30363D?style=flat-square&logo=vercel&logoColor=white&labelColor=111419)

<br/>

<a href="https://cheanota.vercel.app">Demo</a> ·
<a href="#qué-problema-resuelve">Qué resuelve</a> ·
<a href="#cómo-funciona">Cómo funciona</a> ·
<a href="#entidades-del-modelo">Entidades</a> ·
<a href="#frontend">Frontend</a> ·
<a href="#endpoints">Endpoints</a> ·
<a href="#levantarla-y-probarla">Levantarla</a> ·
<a href="#estructura">Estructura</a> ·
<a href="#decisiones-técnicas">Decisiones técnicas</a> ·
<a href="#tests">Tests</a>

</div>

---

```shell
dotnet run --project src/CheAnota.Api
```

> [!NOTE]
> En local la API escucha en `http://localhost:5067` y Scalar queda en `http://localhost:5067/scalar`. En producción (`https://cheanota.vercel.app`), el mismo contenedor sirve la API y la SPA compilada.

## Qué problema resuelve

Cuando aparece algo rápido para anotar —un pago pendiente, un link para ver después, una idea suelta— lo habitual es mandárselo a uno mismo por WhatsApp o "tirarlo" en un bloc de notas. Hacerlo lleva dos segundos, pero el problema llega después:

- **Todo queda mezclado en un solo historial:** tareas con vencimiento, artículos sueltos y notas rápidas conviven sin filtros ni orden.
- **Los links pierden contexto:** semanas después queda solo una URL sin saber de qué trataba ni por qué la guardaste.
- **Las cosas pendientes se olvidan:** si no revisás el chat o la app, el vencimiento pasa de largo.

**Qué hace CheAnota:** mantiene la rapidez de tirar una línea de texto o una URL y delega el orden al backend. Aplica primero las reglas fijas, lee el título y descripción del link si lo hay, usa Gemini para resumir, clasificar y detectar fechas relativas a tu zona horaria, y manda una vez por día un resumen a tu chat privado de Telegram con lo vencido y lo que vence hoy. Desde la web podés buscar, filtrar, corregir a mano, marcar como completado o reclasificar cuando quieras.

## Cómo funciona

```mermaid
flowchart LR
    A[POST /api/inbox] --> B[RulesEngine]
    B --> C[(Postgres<br/>write-first)]
    C --> D{¿Hay URL?}
    D -- Sí --> E[SafeLinkMetadataFetcher<br/>anti-SSRF · 64 KB]
    D -- No --> F[InboxClassifier<br/>IChatClient -> Gemini]
    E --> F
    F --> G[Merger<br/>reglas ganan Type/List]
    G --> H[201 Created]
```

1. **Captura sin fricción:** recibís texto libre, una URL o ambos. Si el link viene metido dentro del texto, se extrae solo.
2. **Reglas antes que IA:** `RulesEngine` evalúa tus reglas habilitadas por prioridad. En tipo y lista gana la prioridad más alta; las etiquetas se acumulan.
3. **Contexto externo + Gemini:** si hay URL, `SafeLinkMetadataFetcher` trae `<title>` y `description` / `og:*`. Con eso, Gemini propone título corto, resumen, tipo, etiquetas y `dueDateUtc` calculada según tu `TimeZoneId`.
4. **Fusión y guardado:** el ítem ya quedó guardado antes de salir a internet; al volver, las reglas pisan a la IA en tipo y lista. Si Gemini falla o no tiene clave, el ítem no se pierde: queda en estado `Fallback`.
5. **Recordatorio diario:** el schedule corre una vez al día, junta los `Pending` vencidos o que vencen hoy y despacha un único resumen por usuario (en modo `Telegram` solo a quienes vincularon su chat desde `/settings`; en modo `Discord` al webhook global).

**Ejemplo de cómo interactúan dos reglas sobre una misma captura:**

| | Match | Prioridad | Acción |
| :--- | :--- | :---: | :--- |
| Regla A | `UrlDomain`: `youtube.com, youtu.be` | `50` | `Link` · lista `Ver después` · tag `video` |
| Regla B | `Content`: `escuchar, disco` | `10` | `Task` · tag `música` |

Si enviás `"Escuchar este disco https://music.youtube.com/watch?v=abc"`, gana la prioridad más alta para tipo y lista (`Link`, `Ver después`) y las etiquetas se suman (`["música", "video"]`).

## Entidades del modelo

Todo dato pertenece a un usuario (`UserId`) y tiene Row Level Security (RLS) habilitado en Supabase.

### `User` (`Users`)
La cuenta dueña de todo lo que se guarda. Permite que varias personas usen la misma instancia (como la demo pública) con datos completamente aislados entre sí. `TimeZoneId` define cómo se interpretan fechas relativas (como `"el viernes"`) y cuándo cambia el día en la vista **Hoy** y en los recordatorios.
- Campos clave: `Id`, `Email` (único), `PasswordHash`, `Role` (`User` | `Admin`), `TimeZoneId` (por defecto `America/Argentina/Buenos_Aires`), `CreatedAtUtc`.
- Ejemplo: una cuenta `martin@ejemplo.com` con `Role = User` y `TimeZoneId = "America/Argentina/Buenos_Aires"`.

### `InboxItem` (`InboxItems`)
La entidad principal: representa cada nota, tarea o link que tiraste al inbox. Conserva siempre lo que escribiste (`RawContent`) y guarda aparte la versión ordenada (`Title`, `Summary`, `Type`, `ListName`, `DueDateUtc`).
- Estados que maneja:
  - `Type`: `Note` (apunte sin acción), `Task` (algo para hacer) o `Link` (recurso web guardado).
  - `Status`: `Pending`, `Completed` o `Archived` (si ya lo resolviste o querés sacarlo de vista sin borrarlo).
  - `ClassificationStatus`: `Pending` (recién guardado), `Classified` (ordenado por IA/reglas), `Fallback` (guardado sin respuesta de IA) o `Manual` (editado a mano desde el detalle; una edición manual deja la clasificación marcada como tal).
- Ejemplo: enviás `"El viernes pagar el gimnasio"` y queda guardado así:
  ```json
  {
    "rawContent": "El viernes pagar el gimnasio",
    "url": null,
    "title": "Pagar el gimnasio",
    "summary": "Abonar la cuota del gimnasio antes de que termine el viernes.",
    "type": "Task",
    "status": "Pending",
    "classificationStatus": "Classified",
    "listName": "Pagos",
    "dueDateUtc": "2026-12-25T21:00:00Z",
    "tags": ["gimnasio", "pagos"]
  }
  ```

### `Tag` (`Tags` + `InboxItemTags`)
Etiquetas cortas y normalizadas para agrupar ítems sin depender de en qué lista cayeron. La combinación `(UserId, Name)` es única, así que nunca se duplican por diferencias de mayúsculas o espacios. Se unen muchos-a-muchos con `InboxItem` mediante la tabla intermedia `InboxItemTags`.
- Campos clave: `Id`, `UserId`, `Name` (hasta 64 caracteres).
- Ejemplo: el tag `video` puede estar aplicado al mismo tiempo a un link guardado en la lista `Ver después` y a una tarea de `"Grabar demo"` en la lista `Proyectos`.

### `Rule` (`Rules`)
Atajos deterministas definidos por cada usuario que corren antes de Gemini. Sirven para garantizar que ciertos dominios o palabras clave se organicen siempre igual, sin depender de lo que infiera el modelo.
- Campos clave: `Id`, `UserId`, `Name`, `Priority` (mayor número gana), `IsEnabled`, `MatchField` (`Content` o `UrlDomain`), `MatchPattern`, `OverrideType` (opcional), `AssignTagName` (opcional), `AssignListName` (opcional), `CreatedAtUtc`.
- Ejemplo:
  ```json
  {
    "name": "Links de YouTube",
    "priority": 50,
    "isEnabled": true,
    "matchField": "UrlDomain",
    "matchPattern": "youtube.com, youtu.be",
    "overrideType": "Link",
    "assignTagName": "video",
    "assignListName": "Ver después"
  }
  ```
  Cualquier URL de `youtube.com`, `music.youtube.com` o `youtu.be` se clasifica automáticamente como `Link`, va a `Ver después` y suma el tag `video`.

### `ReminderLog` (`ReminderLogs`)
Registro de qué recordatorio ya se envió, en qué fecha local del usuario y por qué canal. No lo edita el usuario: existe para garantizar **idempotencia** mediante un índice único `(InboxItemId, ReminderDate)` en PostgreSQL.
- Campos clave: `Id`, `UserId`, `InboxItemId`, `ReminderDate` (`date`), `Channel` (`telegram` o `discord`), `SentAtUtc`.
- Ejemplo: el `26/12/2026` el job diario avisa sobre `"Pagar el gimnasio"` por `telegram` y guarda esa fila. Si el cron se dispara de nuevo ese mismo día por un reintento o una prueba manual, ve el registro y no te manda el mensaje dos veces.

### `UserNotificationChannel` (`UserNotificationChannels`)
Vinculación entre una cuenta de CheAnota y su chat privado en Telegram. Permite que la misma app sea multi-usuario y que los recordatorios de cada cuenta salgan exclusivamente hacia su propio chat.
- Campos clave: `Id`, `UserId`, `Channel` (`telegram`), `ExternalChatId` (ID numérico del chat guardado como texto), `ExternalUsername` (opcional), `IsEnabled`, `LinkedAtUtc`, `LastTestSentAtUtc` (para controlar el cooldown de 60 s al tocar **Enviar prueba**), `UpdatedAtUtc`.
- Reglas de unicidad: `(UserId, Channel)` impide tener dos chats de Telegram simultáneos en la misma cuenta; `(Channel, ExternalChatId)` impide que un mismo chat quede asociado a dos cuentas distintas.
- Ejemplo: vinculás tu cuenta de CheAnota con `@tu_usuario` en Telegram. Si más adelante bloqueás el bot y Telegram devuelve `403`, `IsEnabled` pasa a `false` para dejar de intentar envíos hacia ese chat sin romper los recordatorios del resto de usuarios.

### `TelegramLinkToken` (`TelegramLinkTokens`)
Ticket temporal de un solo uso que conecta la sesión autenticada de la web con tu chat de Telegram sin pedirte que averigües tu `chat_id` a mano.
- Campos clave: `Id`, `UserId`, `TokenHash` (SHA-256 hex de 64 caracteres, único), `ExpiresAtUtc` (+10 min), `UsedAtUtc` (nulo hasta consumirse), `CreatedAtUtc`.
- Ejemplo: cuando tocás **Vincular Telegram** en `/settings`, la API genera un token aleatorio y te devuelve `https://t.me/<bot>?start=<token>`, pero en la tabla guarda solo su hash. Al abrir el link y tocar **Iniciar** en el bot, el webhook busca ese hash, marca `UsedAtUtc` de forma atómica y crea o actualiza tu `UserNotificationChannel`. Si el enlace ya se usó o pasaron 10 minutos, se rechaza.

## Frontend

La interfaz en `web/` está hecha con React, TypeScript, Vite y TanStack Query. En producción se compila dentro del `Dockerfile` y ASP.NET Core la sirve desde `wwwroot` bajo el mismo origen.

| Sección | Qué resuelve |
| :--- | :--- |
| Auth | Registro y login con sesión JWT local |
| Hoy | Pendientes separados en vencidos y que vencen hoy según `TimeZoneId` |
| Inbox y detalle | Captura rápida (`CaptureModal`), filtros, paginado, vista grilla/lista, edición manual, cambio de estado y reclasificación |
| Reglas | CRUD, toggle de activación y panel de prueba (`RuleTesterPanel`) |
| Tags | Listado con cantidad de ítems y eliminación |
| Ajustes (`/settings`) | Datos de cuenta, tema (claro / oscuro / sistema), vista por defecto del inbox y vinculación de Telegram (deep link, polling automático, prueba inmediata y desvinculación) |

## Endpoints

| Método | Ruta | Auth | Descripción |
| :--- | :--- | :---: | :--- |
| `GET` | `/health` | Pública | Health check |
| `POST` | `/api/auth/register` · `/api/auth/login` | Pública | Registro y login (devuelve JWT) |
| `GET` | `/api/auth/me` | `JWT` | Perfil del usuario autenticado |
| `POST` | `/api/inbox` | `JWT` | Captura y corre reglas + metadatos + IA |
| `GET` | `/api/inbox` | `JWT` | Paginado (`page`, `pageSize`) y filtros (`type`, `status`, `classificationStatus`, `tag`, `list`, `q`) |
| `GET` | `/api/inbox/today` | `JWT` | `Pending` separados en `overdue` y `dueToday` según `TimeZoneId` |
| `GET` | `/api/inbox/{id:guid}` | `JWT` | Detalle de un ítem propio (`404` si no existe o es de otro usuario) |
| `PUT` | `/api/inbox/{id:guid}` | `JWT` | Edición manual (`ClassificationStatus = Manual`) |
| `PATCH` | `/api/inbox/{id:guid}/status` | `JWT` | Cambia `Pending`, `Completed` o `Archived` sin tocar la clasificación |
| `DELETE` | `/api/inbox/{id:guid}` | `JWT` | Elimina un ítem propio |
| `POST` | `/api/inbox/{id:guid}/reclassify` | `JWT` | Vuelve a correr reglas, metadatos e IA sobre el ítem |
| `CRUD` | `/api/rules` | `JWT` | `POST`, `GET ?isEnabled=`, `GET/PUT/DELETE /{id:guid}`, `PATCH /{id:guid}/enabled` |
| `GET` · `DELETE` | `/api/tags` · `/api/tags/{id:guid}` | `JWT` | Listado (con `itemCount`) y borrado de tags normalizados |
| `GET` | `/api/notifications/telegram` | `JWT` | Estado de configuración del bot, vinculación, última prueba y enlace pendiente |
| `POST` | `/api/notifications/telegram/link` | `JWT` | Genera un deep link `https://t.me/<bot>?start=<token>` (expira en 10 min) |
| `POST` | `/api/notifications/telegram/test` | `JWT` | Envía una notificación de prueba inmediata (cooldown de 60 s) |
| `DELETE` | `/api/notifications/telegram` | `JWT` | Desvincula el chat y elimina tokens pendientes del usuario |
| `POST` | `/api/integrations/telegram/webhook` | `Secret` | Recibe `/start <token>` desde Telegram (`X-Telegram-Bot-Api-Secret-Token`) |
| `POST` | `/api/internal/reminders/run` | `CRON_SECRET` | Ejecuta el envío diario de recordatorios |

## Levantarla y probarla

**Requisitos:** .NET 10 SDK y PostgreSQL (en Supabase: puerto `6543` Transaction pooler en runtime y `5432` Session pooler para migraciones). Node.js (24 en Docker) solo hace falta para levantar o compilar `web/` fuera del contenedor. Gemini y Telegram/Discord son opcionales.

Los defaults no secretos ya están en `src/CheAnota.Api/appsettings.json` (`Ai:Model = gemini-3.5-flash-lite`, `Ai:TimeoutSeconds = 8`, `Notifications:Provider = Telegram`, `LinkMetadata` con `TimeoutSeconds = 4`, `MaxBytes = 65536`, `MaxRedirects = 3`). Los secretos van en `user-secrets`:

```shell
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "<connection-string-6543>" --project src/CheAnota.Api
dotnet user-secrets set "ConnectionStrings:MigrationsConnection" "<connection-string-5432>" --project src/CheAnota.Api
dotnet user-secrets set "Jwt:SigningKey" "$(openssl rand -base64 48)" --project src/CheAnota.Api
dotnet user-secrets set "CRON_SECRET" "$(openssl rand -hex 32)" --project src/CheAnota.Api
dotnet user-secrets set "Ai:ApiKey" "<gemini-api-key>" --project src/CheAnota.Api
```

Aplicar migraciones y (opcional) correr el frontend en modo desarrollo:

```shell
dotnet ef database update --project src/CheAnota.Api

cd web
npm ci
# Revisá web/.env.example y definí VITE_API_BASE_URL=http://localhost:5067 en web/.env.local
npm run dev
```

<details>
<summary><b>Configurar Telegram (multi-usuario) / Discord y deploy en Vercel</b></summary>

<br/>

```shell
# Telegram multi-usuario (sin TelegramChatId: cada usuario vincula su chat desde /settings)
dotnet user-secrets set "Notifications:Provider" "Telegram" --project src/CheAnota.Api
dotnet user-secrets set "Notifications:TelegramBotToken" "<bot-token>" --project src/CheAnota.Api
dotnet user-secrets set "Notifications:TelegramBotUsername" "<bot-username-sin-arroba>" --project src/CheAnota.Api
dotnet user-secrets set "Notifications:TelegramWebhookSecret" "$(openssl rand -hex 32)" --project src/CheAnota.Api

# O Discord (webhook único global)
dotnet user-secrets set "Notifications:Provider" "Discord" --project src/CheAnota.Api
dotnet user-secrets set "Notifications:DiscordWebhookUrl" "<webhook-https>" --project src/CheAnota.Api
```

> [!TIP]
> Para ver qué claves cargaste sin imprimir valores: `dotnet user-secrets list --project src/CheAnota.Api | cut -d= -f1`.

**Vercel:** `vercel.json` usa `"framework": "container"` y define el schedule `daily-reminders` (`0 8 * * *`, `America/Argentina/Buenos_Aires`, `POST /api/internal/reminders/run`). Cargá los mismos secretos en **Settings → Environment Variables** con doble guion bajo (`ConnectionStrings__DefaultConnection`, `Jwt__SigningKey`, `Ai__ApiKey`, `Notifications__*`), excepto `CRON_SECRET`, que va sin prefijo para que Vercel arme el header `Authorization: Bearer <CRON_SECRET>`. Tras agregar o rotar variables en Vercel hay que hacer **Redeploy** para que el contenedor las tome.

**Registrar el webhook de Telegram (una sola vez tras desplegar):**

```shell
curl -X POST "[https://api.telegram.org/bot](https://api.telegram.org/bot)<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "[https://TU-DOMINIO.vercel.app/api/integrations/telegram/webhook](https://TU-DOMINIO.vercel.app/api/integrations/telegram/webhook)",
    "secret_token": "<TELEGRAM_WEBHOOK_SECRET>",
    "allowed_updates": ["message"],
    "drop_pending_updates": true
  }'
```

Podés revisar el estado de entrega en `https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getWebhookInfo` (tiene que mostrar la URL exacta y sin `last_error_message`). Activar el webhook deshabilita `getUpdates`.

</details>

### Ejemplos rápidos

Crear una regla y capturar una nota (usando el JWT de `/api/auth/login`):

```shell
curl -i -X POST http://localhost:5067/api/rules \
  -H "Authorization: Bearer <tu-jwt>" \
  -H "Content-Type: application/json" \
  -d '{"name":"Links de YouTube","priority":50,"isEnabled":true,"matchField":"UrlDomain","matchPattern":"youtube.com, youtu.be","overrideType":"Link","assignTagName":"video","assignListName":"Ver después"}'

curl -i -X POST http://localhost:5067/api/inbox \
  -H "Authorization: Bearer <tu-jwt>" \
  -H "Content-Type: application/json" \
  -d '{"rawContent":"El viernes pagar el gimnasio"}'
```

Probar los recordatorios a mano:

```shell
curl -i -X POST http://localhost:5067/api/internal/reminders/run \
  -H "Authorization: Bearer <valor-de-CRON_SECRET>"
```

```json
{"channel":"telegram","configured":true,"usersNotified":0,"itemsNotified":0,"skippedAlreadySent":0,"skippedNoChannel":0,"failedUsers":0}
```

> [!IMPORTANT]
> `/api/internal/reminders/run` tiene `.AllowAnonymous()` y valida únicamente `CRON_SECRET`. Si mandás el JWT de Scalar responde `401 Unauthorized`.

## Estructura

```text
CheAnota/
├── .github/workflows/          # CI (build + dotnet test)
├── assets/
│   └── logo.png                # Logo 1:1 del proyecto
├── src/CheAnota.Api/
│   ├── Common/
│   │   ├── Auth/ · Errors/ · OpenApi/ · Pagination/ · Validation/
│   │   └── Features/
│   │       ├── Inbox/          # Endpoints, DTOs, validadores y helpers
│   │       └── Tags/           # Endpoints y resolución de tags
│   ├── Data/
│   │   ├── Configurations/
│   │   └── Migrations/         # Esquema + RLS lockdown en Supabase
│   ├── Domain/
│   │   ├── Entities/           # User, InboxItem, Tag, Rule, ReminderLog, UserNotificationChannel, TelegramLinkToken
│   │   └── Enums/
│   ├── Features/
│   │   ├── Auth/ · Health/
│   │   ├── Notifications/      # TelegramNotificationEndpoints (vinculación, test, webhook)
│   │   ├── Reminders/          # CronSecretVerifier, ReminderRunner, endpoints
│   │   └── Rules/              # RulesEngine y CRUD de reglas
│   ├── Integrations/
│   │   ├── Ai/                 # DisabledChatClient, InboxClassifier, Merger
│   │   ├── Links/              # UrlSafetyGuard, HtmlMetadataParser, SafeLinkMetadataFetcher
│   │   └── Notifications/      # DiscordNotificationSender, TelegramBotSender, DisabledNotificationSender
│   ├── Properties/
│   ├── Program.cs
│   └── appsettings.json
├── tests/CheAnota.Tests/
│   ├── Fakes/                  # FakeChatClient
│   └── Inbox/ · Links/ · Reminders/ · Rules/
├── web/
│   ├── public/logo.png
│   ├── src/
│   │   ├── app/                # AppShell, AuthProvider, ThemeProvider, RouteGuards, router, queryClient
│   │   ├── common/             # api/, auth/, components/, lib/, styles/
│   │   ├── features/           # auth/, inbox/, rules/, settings/, tags/, today/
│   │   └── test/
│   ├── .env.example
│   ├── package.json
│   └── vite.config.ts
├── CheAnota.slnx
├── Dockerfile                  # Build multi-stage (node:24-alpine + dotnet SDK/runtime 10)
└── vercel.json
```

## Decisiones técnicas

- **Write-first + prioridad de reglas:** `CaptureItemAsync` persiste el ítem con el resultado de `RulesEngine` antes de llamar afuera. Si Gemini falla, vence el timeout o falta `Ai:ApiKey` (`DisabledChatClient`), la nota queda guardada en `Fallback`. Al fusionar, las reglas ganan en `Type` y `ListName` y los tags se mezclan sin repetidos.
- **IA desacoplada y sin filtrar notas:** solo `Program.cs` instancia `Google.GenAI` (`.AsIChatClient(model)`). `InboxClassifier` depende solo de `IChatClient`, pide JSON Schema (`useJsonSchemaResponseFormat: true`) y corta con `.WaitAsync(...)`. No se loguea `rawContent` ni se activa `.UseLogging()`. La entrada y los metadatos externos van envueltos en tags (`<entrada>`, `<pagina_titulo>`, `<pagina_descripcion>`) como datos no confiables.
- **Vinculación segura con Telegram y RLS:** los tokens de enlace (32 bytes Base64Url, expiración de 10 min) solo se guardan como hash SHA-256 en `TelegramLinkTokens` y se consumen de forma atómica (`ExecuteUpdateAsync`). El webhook valida `X-Telegram-Bot-Api-Secret-Token` en tiempo constante (SHA-256 + `CryptographicOperations.FixedTimeEquals`), acepta solo chats privados (`type == "private"`) y reasigna en transacción si el chat ya estaba asociado a otra cuenta. `TelegramBotSender` nunca loguea excepciones ni cuerpos de error para evitar filtrar el token incluido en la URL. Todas las tablas (incluidas `UserNotificationChannels` y `TelegramLinkTokens`) tienen RLS habilitado con permisos revocados para `anon` y `authenticated`.
- **Idempotencia en pooler `6543`:** el Transaction pooler de Supabase no soporta *session advisory locks*, así que `ReminderRunner` inserta primero en `ReminderLogs` apoyándose en el índice único `(InboxItemId, ReminderDate)` (ante carrera, Postgres devuelve `23505`; si falla el envío, libera los registros para reintentar). Si un usuario bloquea el bot o el chat deja de ser válido (`403`/`400`), el canal se deshabilita sin afectar al resto del batch. `CronSecretVerifier` compara en tiempo constante y falla cerrado (`503`) si falta `CRON_SECRET`.
- **Anti-SSRF y DNS rebinding:** `SafeLinkMetadataFetcher` desactiva redirects automáticos y valida DNS/IPs en `SocketsHttpHandler.ConnectCallback` antes de abrir el socket (solo `http`/`https`, puertos `80`/`443`, sin `user:pass@`, sin loopback, IPs privadas, `169.254.0.0/16` ni IPv6 encapsuladas). Corta si no es HTML y lee hasta `65536` bytes.
- **Un solo contenedor para API + SPA:** `Dockerfile` compila `web/` con `node:24-alpine` y copia `dist` a `wwwroot` dentro de `mcr.microsoft.com/dotnet/aspnet:10.0` (usuario no-root `$APP_UID`). `Program.cs` marca `/assets` como `immutable`, `index.html` con `no-cache` y devuelve `404` en `/api`, `/health` y `/assets` antes del fallback SPA.

```csharp
public static SocketsHttpHandler CreateSafeHandler() =>
    new()
    {
        AllowAutoRedirect = false,
        UseCookies = false,
        AutomaticDecompression = DecompressionMethods.GZip
                                 | DecompressionMethods.Deflate
                                 | DecompressionMethods.Brotli,
        PooledConnectionLifetime = TimeSpan.FromMinutes(2),
        ConnectCallback = ConnectToValidatedAddressAsync
    };
```

## Tests

Corren offline (sin Postgres, sin gastar cuota de Gemini y sin llamadas HTTP reales):

```shell
dotnet test
cd web && npx tsc --noEmit && npm run build
```

| Suite | Tests | Qué cubre |
| :--- | :---: | :--- |
| `RulesEngineTests` | 13 | Matching de texto/subdominios, prioridad y tags |
| `InboxClassifierTests` | 9 | `FakeChatClient`, JSON válido/inválido, fechas, timeout, fallback y merge |
| `ReminderTests` | 20 | `CronSecretVerifier`, formateo, `DiscordNotificationSender` y `TelegramBotSender` |
| `LinkMetadataTests` | 31 | `UrlSafetyGuard`, `HtmlMetadataParser`, redirects y lectura acotada |
| **Total** | **73** | |

---

<div align="center">
  <sub>Bugs o sugerencias: abrí un issue o mandá un PR.</sub>
</div>