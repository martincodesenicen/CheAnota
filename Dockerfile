# --- Nueva etapa para compilar el frontend ---
FROM node:24-alpine AS web-build
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# Stage 1: Build y publish con el SDK de .NET 10
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Copiar primero solo el .csproj para aprovechar la caché de capas de Docker
COPY ["src/CheAnota.Api/CheAnota.Api.csproj", "src/CheAnota.Api/"]
RUN dotnet restore "src/CheAnota.Api/CheAnota.Api.csproj"

# Copiar el código fuente de la API y publicar en Release
COPY ["src/CheAnota.Api/", "src/CheAnota.Api/"]
RUN dotnet publish "src/CheAnota.Api/CheAnota.Api.csproj" \
    -c Release \
    -o /app/publish \
    --no-restore \
    /p:UseAppHost=false

# Stage 2: Runtime mínimo de ASP.NET Core 10
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app

ENV PORT=8080
ENV ASPNETCORE_ENVIRONMENT=Production
EXPOSE 8080

COPY --from=build /app/publish .

COPY --from=web-build /web/dist ./wwwroot

# Usuario no-root predefinido en las imágenes oficiales de .NET
USER $APP_UID

ENTRYPOINT ["dotnet", "CheAnota.Api.dll"]