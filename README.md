<div align="center">

<img src="assets/logo.png" alt="Logo de CheAnota" width="96" height="96" />

# CheAnota

API en .NET 10 y PostgreSQL (Supabase) para capturar notas, tareas y links en un solo inbox.<br/>
Aplica reglas propias, saca metadatos de URLs (anti-SSRF), clasifica con Gemini vía <code>IChatClient</code> y envía recordatorios diarios sin duplicados.

<br/>

![.NET 10](https://img.shields.io/badge/.NET-10.0-512BD4?style=flat-square&logo=dotnet&logoColor=white&labelColor=111419)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-16A34A?style=flat-square&logo=supabase&logoColor=1FD666&labelColor=111419)
![Tests](https://img.shields.io/badge/xUnit-66%20tests-16A34A?style=flat-square&labelColor=111419)
![Vercel](https://img.shields.io/badge/Deploy-Vercel-30363D?style=flat-square&logo=vercel&logoColor=white&labelColor=111419)

<br/>

<a href="#cómo-funciona">Cómo funciona</a> ·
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
> Cuando levanta en local escucha en `http://localhost:5067` y la documentación interactiva (Scalar) queda en `http://localhost:5067/scalar`.

## Cómo funciona

La idea es tirar algo rápido —como mandarte un mensaje a vos mismo— y que el backend lo ordene solo:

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

- **Inbox (`InboxItem`):** acepta texto libre, una URL o ambos. Si el link viene dentro del texto, lo extrae solo.
- **Reglas (`Rule`):** filtros deterministas con prioridad que corren **antes** de Gemini. Sirven para fijar `Type` (`Note`, `Task`, `Link`), `ListName` y tags cuando el texto incluye ciertas palabras (`Content`) o la URL pertenece a un dominio (`UrlDomain`). En tipo y lista gana la prioridad más alta; los tags se suman.
- **Metadatos y clasificación:** si hay URL, lee `<title>` y `description` / `og:*` para dar contexto. Después Gemini arma título corto, resumen y fecha límite relativa a tu `TimeZoneId` (por ej. `"El viernes pagar el gimnasio"`).
- **Recordatorios:** un schedule diario agrupa los ítems `Pending` vencidos o que vencen hoy y manda un solo resumen por Discord o Telegram.

**Ejemplo de cómo interactúan las reglas:**

| | Match | Prioridad | Acción |
| :--- | :--- | :---: | :--- |
| Regla A | `UrlDomain`: `youtube.com, youtu.be` | `50` | `Link` · lista `Ver después` · tag `video` |
| Regla B | `Content`: `escuchar, disco` | `10` | `Task` · tag `música` |

Si enviás `"Escuchar este disco https://music.youtube.com/watch?v=abc"`, gana la prioridad más alta para tipo y lista (`Link`, `Ver después`) y las etiquetas se acumulan (`["música", "video"]`).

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
| `POST` | `/api/internal/reminders/run` | `CRON_SECRET` | Ejecuta el envío diario de recordatorios |

## Levantarla y probarla

**Requisitos:** .NET 10 SDK y PostgreSQL (en Supabase: puerto `6543` Transaction pooler en runtime y `5432` Session pooler para migraciones). Gemini y Discord/Telegram son opcionales.

Los defaults no secretos ya están en `src/CheAnota.Api/appsettings.json` (`Ai:Model = gemini-3.5-flash-lite`, `Ai:TimeoutSeconds = 8`, `Notifications:Provider = Discord`, `LinkMetadata` con `TimeoutSeconds = 4`, `MaxBytes = 65536`, `MaxRedirects = 3`). Los secretos van en `user-secrets`:

```shell
dotnet user-secrets set "ConnectionStrings:DefaultConnection" "<connection-string-6543>" --project src/CheAnota.Api
dotnet user-secrets set "ConnectionStrings:MigrationsConnection" "<connection-string-5432>" --project src/CheAnota.Api
dotnet user-secrets set "Jwt:SigningKey" "$(openssl rand -base64 48)" --project src/CheAnota.Api
dotnet user-secrets set "CRON_SECRET" "$(openssl rand -hex 32)" --project src/CheAnota.Api
dotnet user-secrets set "Ai:ApiKey" "<gemini-api-key>" --project src/CheAnota.Api
```

<details>
<summary><b>Configurar Discord / Telegram y deploy en Vercel</b></summary>

<br/>

```shell
# Discord
dotnet user-secrets set "Notifications:Provider" "Discord" --project src/CheAnota.Api
dotnet user-secrets set "Notifications:DiscordWebhookUrl" "<webhook-https>" --project src/CheAnota.Api

# O Telegram
dotnet user-secrets set "Notifications:Provider" "Telegram" --project src/CheAnota.Api
dotnet user-secrets set "Notifications:TelegramBotToken" "<bot-token>" --project src/CheAnota.Api
dotnet user-secrets set "Notifications:TelegramChatId" "<chat-id>" --project src/CheAnota.Api
```

> [!TIP]
> `TelegramChatId` es tu ID numérico de chat (sale en `https://api.telegram.org/bot<TOKEN>/getUpdates` tras mandarle `/start` al bot), no el prefijo del token. Para ver qué claves cargaste sin imprimir valores: `dotnet user-secrets list --project src/CheAnota.Api | cut -d= -f1`.

**Vercel:** `vercel.json` usa `"framework": "container"` y define el schedule `daily-reminders` (`0 8 * * *`, `America/Argentina/Buenos_Aires`, `POST /api/internal/reminders/run`). Cargá los mismos secretos en **Settings → Environment Variables** con doble guion bajo (`ConnectionStrings__DefaultConnection`, `Jwt__SigningKey`, `Ai__ApiKey`, `Notifications__*`), excepto `CRON_SECRET`, que va sin prefijo para que Vercel arme el header `Authorization: Bearer <CRON_SECRET>`.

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
{"channel":"telegram","configured":true,"usersNotified":0,"itemsNotified":0,"skippedAlreadySent":0,"failedUsers":0}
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
│   │   └── Migrations/
│   ├── Domain/
│   │   ├── Entities/
│   │   └── Enums/
│   ├── Features/
│   │   ├── Auth/ · Health/
│   │   ├── Reminders/          # CronSecretVerifier, ReminderRunner, endpoints
│   │   └── Rules/              # RulesEngine y CRUD de reglas
│   ├── Integrations/
│   │   ├── Ai/                 # DisabledChatClient, InboxClassifier, Merger
│   │   ├── Links/              # UrlSafetyGuard, HtmlMetadataParser, SafeLinkMetadataFetcher
│   │   └── Notifications/      # DiscordNotificationSender, TelegramNotificationSender
│   ├── Properties/
│   ├── Program.cs
│   └── appsettings.json
├── tests/CheAnota.Tests/
│   ├── Fakes/                  # FakeChatClient
│   └── Inbox/ · Links/ · Reminders/ · Rules/
└── vercel.json
```

## Decisiones técnicas

- **Write-first + prioridad de reglas:** `CaptureItemAsync` persiste el ítem con el resultado de `RulesEngine` antes de llamar afuera. Si Gemini falla, vence el timeout o falta `Ai:ApiKey` (`DisabledChatClient`), la nota queda guardada en `Fallback`. Al fusionar, las reglas ganan en `Type` y `ListName` y los tags se mezclan sin repetidos.
- **IA desacoplada y sin filtrar notas:** solo `Program.cs` instancia `Google.GenAI` (`.AsIChatClient(model)`). `InboxClassifier` depende solo de `IChatClient`, pide JSON Schema (`useJsonSchemaResponseFormat: true`) y corta con `.WaitAsync(...)`. No se loguea `rawContent` ni se activa `.UseLogging()`. La entrada y los metadatos externos van envueltos en tags (`<entrada>`, `<pagina_titulo>`, `<pagina_descripcion>`) como datos no confiables.
- **Idempotencia en pooler `6543`:** el Transaction pooler de Supabase no soporta *session advisory locks*, así que `ReminderRunner` inserta primero en `ReminderLogs` apoyándose en el índice único `(InboxItemId, ReminderDate)` (ante carrera, Postgres devuelve `23505`; si falla el envío, se borran los registros reclamados para reintentar). `CronSecretVerifier` compara en tiempo constante (`CryptographicOperations.FixedTimeEquals`) y falla cerrado (`503`) si falta `CRON_SECRET`.
- **Anti-SSRF y DNS rebinding:** `SafeLinkMetadataFetcher` desactiva redirects automáticos y valida DNS/IPs en `SocketsHttpHandler.ConnectCallback` antes de abrir el socket (solo `http`/`https`, puertos `80`/`443`, sin `user:pass@`, sin loopback, IPs privadas, `169.254.0.0/16` ni IPv6 encapsuladas). Corta si no es HTML y lee hasta `65536` bytes.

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
```

| Suite | Tests | Qué cubre |
| :--- | :---: | :--- |
| `RulesEngineTests` | 13 | Matching de texto/subdominios, prioridad y tags |
| `InboxClassifierTests` | 9 | `FakeChatClient`, JSON válido/inválido, fechas, timeout, fallback y merge |
| `ReminderTests` | 13 | `CronSecretVerifier`, formateo y `DiscordNotificationSender` |
| `LinkMetadataTests` | 31 | `UrlSafetyGuard`, `HtmlMetadataParser`, redirects y lectura acotada |
| **Total** | **66** | |

---

<div align="center">
  <sub>Bugs o sugerencias: abrí un issue o mandá un PR.</sub>
</div>