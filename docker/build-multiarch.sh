#!/bin/sh
# Сборка образа сразу под amd64, arm64 и armv7 (для публикации в реестр или переноса на другой NAS).
# Пример: ./build-multiarch.sh ghcr.io/ВАШ-ЛОГИН/softmonitor:latest --push
#         ./build-multiarch.sh softmonitor:latest            (только собрать, без публикации)
set -e
TAG="${1:-softmonitor:latest}"; shift || true
docker buildx inspect softmonitor-builder >/dev/null 2>&1 || docker buildx create --name softmonitor-builder >/dev/null
docker buildx build --builder softmonitor-builder \
  --platform linux/amd64,linux/arm64,linux/arm/v7 \
  -t "$TAG" "$@" "$(dirname "$0")"
