# Софтмонитор для NAS. Без зависимостей: только Node.js из официального образа.
# Платформы: linux/amd64, linux/arm64, linux/arm/v7 (сборка не требует эмуляции: нет шагов RUN).
FROM node:22-alpine

LABEL org.opencontainers.image.title="Софтмонитор" \
      org.opencontainers.image.description="Следит за релизами GitHub/Gitea по расписанию, веб-интерфейс и уведомления"

ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data \
    TZ=Asia/Tashkent

WORKDIR /app
COPY app/ /app/

VOLUME /data
EXPOSE 8080

HEALTHCHECK --interval=60s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:${PORT}/healthz || exit 1

# Стартует от root только чтобы выдать права на /data, затем сам переходит на PUID:PGID (по умолчанию 1000).
CMD ["node", "/app/server.js"]
