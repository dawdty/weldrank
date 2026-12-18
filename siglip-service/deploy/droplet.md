# Alternative: plain Droplet + Docker + Caddy (HTTPS)

Cheaper than App Platform for an always-on CPU service and gives you SSH for debugging.
One droplet runs both containers from the same image:

| container | `SERVICE_MODE` | routes via Caddy |
|---|---|---|
| `weldrank-siglip` (service `siglip`) | `weld` | everything else: `/classify`, `/healthz` |
| `weldrank-moderation` (service `moderation`) | `moderation` | `/moderate`, `/moderation/healthz` (→ `/healthz`) |
| `weldrank-caddy` | — | TLS on :443 |

## 1. Create the droplet

```sh
# 2 vCPU / 4 GB (Basic, regular) + 2 GB swap (below) for weld + moderation.
doctl compute droplet create weldrank-siglip \
  --region nyc3 --size s-2vcpu-4gb --image docker-20-04 \
  --ssh-keys "$(doctl compute ssh-key list --format ID --no-header | head -1)" \
  --enable-monitoring --wait
# (Docker marketplace image slug: check `doctl compute image list-application | grep -i docker`;
#  or use ubuntu-24-04-x64 and install Docker with `curl -fsSL https://get.docker.com | sh`.)

doctl compute droplet list --format Name,PublicIPv4
```

Point a DNS A record (e.g. `siglip.example.com`) at the droplet IP. If the domain is on DO:

```sh
doctl compute domain records create example.com --record-type A --record-name siglip --record-data <IP>
```

Lock the firewall down to SSH + HTTP(S):

```sh
doctl compute firewall create --name siglip-fw \
  --droplet-ids <DROPLET_ID> \
  --inbound-rules "protocol:tcp,ports:22,address:0.0.0.0/0 protocol:tcp,ports:80,address:0.0.0.0/0 protocol:tcp,ports:443,address:0.0.0.0/0 protocol:udp,ports:443,address:0.0.0.0/0" \
  --outbound-rules "protocol:tcp,ports:all,address:0.0.0.0/0 protocol:udp,ports:all,address:0.0.0.0/0"
```

## 2. Swap (2 GB)

```sh
ssh root@<IP>
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
sysctl vm.swappiness=10 && echo 'vm.swappiness=10' > /etc/sysctl.d/99-swappiness.conf
```

## 3. Build and run (docker compose)

```sh
ssh root@<IP>
git clone https://github.com/YOUR_GITHUB_USER/weldrank.git && cd weldrank/siglip-service
echo "SIGLIP_API_KEY=$(openssl rand -hex 32)" > .env && chmod 600 .env && cat .env  # copy into Vercel/Next env
echo "MODERATION_API_KEY=$(openssl rand -hex 32)" > .env.moderation && chmod 600 .env.moderation && cat .env.moderation
sed -i 's/siglip.example.com/YOUR.DOMAIN/' deploy/Caddyfile
docker compose -f deploy/docker-compose.yml up -d --build   # first build downloads ~1.5 GB of weights
docker compose -f deploy/docker-compose.yml ps               # moderation starts once siglip is healthy
curl -s https://YOUR.DOMAIN/healthz              # weld:       {"ok":true,"model":...}
curl -s https://YOUR.DOMAIN/moderation/healthz   # moderation: {"ok":true,"model":...}
```

Next.js env: `SIGLIP_SERVICE_URL=https://YOUR.DOMAIN`, `SIGLIP_API_KEY` from `.env`,
`MODERATION_SERVICE_URL=https://YOUR.DOMAIN`, `MODERATION_API_KEY` from `.env.moderation`.
Optional tuning goes into the same env files (`SIGLIP_*` / `MODERATION_*`, see README).
The weld cutoff `SIGLIP_WELD_THRESHOLD` defaults to **0.9** (no need to set it); the
Next.js upload route also rejects anything below 0.9 (`WELD_MIN_CONFIDENCE`), so a
lower value in `.env` will not let more uploads through without changing that too.

### Memory budget

Measured per process (real model, 2 threads): ~0.93 GB anonymous memory at peak,
1.6-1.7 GB max RSS including the mmapped 1.5 GB checkpoint (clean file pages, shared
between both containers through the page cache because they run the same image).

| | `mem_limit` | `memswap_limit` |
|---|---|---|
| siglip | 2 GB | 2.5 GB (≤ 512 MB swap) |
| moderation | 2 GB | 2.5 GB (≤ 512 MB swap) |
| caddy | 256 MB | — |

4.25 GB of hard limits against 4 GB RAM + 2 GB swap, with ~1 GB anonymous memory
actually used per model at steady state. `moderation` waits for `siglip` to be
healthy (`depends_on: condition: service_healthy`), so the two load peaks never
overlap. Watch with `docker stats --no-stream`. If you swap the model for a larger
checkpoint (e.g. so400m) this no longer fits: use an 8 GB droplet.

## Plain `docker run` (no compose)

```sh
docker build -t weldrank-siglip siglip-service
docker network create siglip
docker run -d --name siglip --network siglip --restart unless-stopped \
  --env-file siglip-service/.env -e SIGLIP_THREADS=2 --memory 2g --memory-swap 2560m weldrank-siglip
# start moderation once `docker inspect -f '{{.State.Health.Status}}' siglip` says healthy
docker run -d --name moderation --network siglip --restart unless-stopped \
  --env-file siglip-service/.env.moderation -e SERVICE_MODE=moderation -e SIGLIP_THREADS=2 \
  --memory 2g --memory-swap 2560m weldrank-siglip
docker run -d --name caddy --network siglip --restart unless-stopped \
  -p 80:80 -p 443:443 -p 443:443/udp \
  -v $PWD/siglip-service/deploy/Caddyfile:/etc/caddy/Caddyfile:ro \
  -v caddy_data:/data caddy:2
```

(Caddyfile proxies to `siglip:8080` and `moderation:8080`, i.e. the container names on the shared network.)

## Update

```sh
cd weldrank && git pull && docker compose -f siglip-service/deploy/docker-compose.yml up -d --build
```
