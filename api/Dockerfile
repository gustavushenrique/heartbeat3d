# syntax=docker/dockerfile:1

# Imagem da API e do worker. Três estágios: desenvolvimento (com hot reload), compilação e a
# imagem final, que leva só os binários (api, worker, create-admin e seed).

# ---------- desenvolvimento ----------
# Usado pelo compose.yaml. O código entra por volume; o air recompila a cada mudança.
FROM golang:1.26-alpine AS dev
WORKDIR /src
# O cache de módulos e de compilação fica em volumes do Compose, e não na imagem.
ENV GOFLAGS=-buildvcs=false
# wget, para o healthcheck do Compose, já vem na imagem alpine.
CMD ["go", "tool", "air", "-c", ".air.toml"]

# ---------- compilação ----------
FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
# O go.mod também fixa as ferramentas (sqlc, air). Baixar só o que os binários usam evita
# trazer as dependências delas para a imagem.
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    --mount=type=bind,source=.,target=/src \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/ ./cmd/api ./cmd/worker ./cmd/create-admin ./cmd/seed

# ---------- final ----------
# Distroless: sem shell e sem gerenciador de pacotes, com certificados e fusos horários, e
# rodando como usuário sem privilégio.
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/api /out/worker /out/create-admin /out/seed /usr/local/bin/
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/api"]
