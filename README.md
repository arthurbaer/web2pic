# Screenshot-Dienst

Ein kleiner selbst-hostbarer Dienst, der Screenshots von Domains/URLs erstellt und im Browser anzeigt. Nutzt Node.js, Express und Puppeteer (echtes Chromium im Hintergrund).

## Lokal starten mit Docker Compose

```bash
docker compose up -d --build
```

Danach im Browser öffnen: `http://<server-ip>:3000`

Screenshots werden im Ordner `./data` zwischengespeichert (Standard: 60 Minuten Cache).

## Auf TrueNAS SCALE

Am einfachsten als **Custom App**:

1. Apps -> Discover Apps -> "Custom App" (Launch Docker Image)
2. Image: entweder das mitgelieferte `Dockerfile` per eigener Registry/CI bauen und pushen, oder das Repo per Git auf den Server holen und mit `docker compose up -d --build` direkt via SSH/Shell starten (z. B. in einem eigenen App-Pool-Verzeichnis wie `/mnt/application-pool/screenshot-service`)
3. Port: Container-Port `3000` auf einen freien Host-Port mappen
4. Volume: Host-Pfad (z. B. `/mnt/application-pool/screenshot-service/data`) auf `/usr/src/app/data` mounten, damit der Cache persistent bleibt
5. Optional: über NPMplus einen Reverse-Proxy-Host anlegen, um den Dienst über eine eigene Subdomain mit TLS erreichbar zu machen

## Konfiguration (Umgebungsvariablen)

| Variable | Beschreibung | Standard |
|---|---|---|
| `PORT` | Port des Servers | `3000` |
| `DATA_DIR` | Speicherort für Screenshots | `./data` |
| `CACHE_TTL_MINUTES` | Wie lange ein Screenshot aus dem Cache bedient wird, bevor neu geladen wird | `60` |
| `MAX_CONCURRENT` | Wie viele Screenshots gleichzeitig erstellt werden dürfen (schont RAM/CPU) | `2` |

## API

`POST /api/screenshot`

```json
{
  "url": "example.com",
  "mobile": false,
  "fullPage": true
}
```

Antwort:

```json
{
  "ok": true,
  "cached": false,
  "imageUrl": "/screenshots/<hash>.png",
  "url": "https://example.com/"
}
```

## Sicherheitshinweise

- Der Dienst blockiert Anfragen an `localhost`, private IP-Bereiche (`10.x`, `172.16-31.x`, `192.168.x`) und `.local`-Adressen, um SSRF-artige Zugriffe auf dein internes Netzwerk zu verhindern.
- Wenn der Dienst öffentlich erreichbar sein soll, empfiehlt sich zusätzlich Rate-Limiting auf Reverse-Proxy-Ebene (z. B. via CrowdSec/NPMplus, das du ja bereits im Einsatz hast) sowie ggf. eine einfache Authentifizierung (Basic Auth im Reverse Proxy).
- Puppeteer/Chromium benötigt spürbar RAM (~300-500 MB pro Instanz); `MAX_CONCURRENT` entsprechend niedrig halten auf kleineren Systemen.
