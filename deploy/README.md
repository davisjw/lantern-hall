# Lantern Hall on a server

Two ways to run it. Either is enough.

## Docker

From the project root, with Docker installed:

```bash
bash deploy/run.sh --docker
```

The table listens on port 8080. `docker compose logs -f` follows it. `docker compose down` stops it.

To watch it and restart it if it stops answering:

```bash
DOCKER=1 bash deploy/monitor.sh
```

To rotate its logs and cycle the container:

```bash
DOCKER=1 bash deploy/rotate.sh
```

## Ubuntu

On the server, as root, from this checkout:

```bash
sudo bash deploy/install.sh
```

That installs Node 22 if needed, copies the app to `/opt/lantern-hall`, builds it, and starts two systemd units: `lantern-hall` (the table) and `lantern-hall-monitor` (restarts it if it stops answering). A nightly cron runs `deploy/rotate.sh`, which keeps 14 days of logs and cycles the process.

```bash
sudo bash deploy/run.sh --service
systemctl status lantern-hall
bash deploy/rotate.sh --force
```

The table is at `http://<server>:8080/`. Play stays in each browser. Nothing here needs an account or a database.
