# Notice
This is a fully vibecoded tool with no human verfication. It has been created for private use. No support will be provided. Do with it what you want 

## Schematic search

Self-hosted viewer for schematic scans with searchable part markers. No login: keep it on your LAN or VPN.

## Run
1. Push this folder to a public GitHub repo.
2. Copy `docker-compose.example.yml` to `docker-compose.yml` and set your repo URL.
3. `docker compose up -d --build`, then open `http://<pi>:8080`.

Update: `docker compose build --no-cache && docker compose up -d`.
All data is in `./data`; back up that folder.
