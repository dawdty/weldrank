# Alternative: plain Droplet + Docker + Caddy (HTTPS)

Cheaper than App Platform for an always-on CPU service and gives you SSH for debugging.

## 1. Create the droplet

```sh
# 2 vCPU / 4 GB (Basic, regular). 2 GB works only if you add swap; startup peaks ~2-2.5 GB.
doctl compute droplet create welderrank-siglip \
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

## 2. Build and run (docker compose)

```sh
ssh root@<IP>
git clone https://github.com/YOUR_GITHUB_USER/welderrank.git && cd welderrank/siglip-service
echo "SIGLIP_API_KEY=$(openssl rand -hex 32)" > .env && chmod 600 .env && cat .env  # copy into Vercel/Next env
sed -i 's/siglip.example.com/YOUR.DOMAIN/' deploy/Caddyfile
docker compose -f deploy/docker-compose.yml up -d --build   # first build downloads ~1.5 GB of weights
curl -s https://YOUR.DOMAIN/healthz
```

## Plain `docker run` (no compose)

```sh
docker build -t welderrank-siglip siglip-service
docker network create siglip
docker run -d --name siglip --network siglip --restart unless-stopped \
  --env-file siglip-service/.env -e SIGLIP_THREADS=2 --memory 3g welderrank-siglip
docker run -d --name caddy --network siglip --restart unless-stopped \
  -p 80:80 -p 443:443 -p 443:443/udp \
  -v $PWD/siglip-service/deploy/Caddyfile:/etc/caddy/Caddyfile:ro \
  -v caddy_data:/data caddy:2
```

(Caddyfile proxies to `siglip:8080`, i.e. the container name on the shared network.)

## Update

```sh
cd welderrank && git pull && docker compose -f siglip-service/deploy/docker-compose.yml up -d --build
```
