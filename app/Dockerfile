# syntax=docker/dockerfile:1

# Front no ambiente local: o servidor de desenvolvimento do Vite, com o código por volume.
# Na produção o front é estático (npm run build) e não usa esta imagem.
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
EXPOSE 5173
# --host faz o Vite escutar fora do container.
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
