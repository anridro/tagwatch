#!/bin/sh
# Сборка образа сразу под amd64, arm64 и armv7 (для публикации в реестр или переноса на другой NAS).
# Пример: ./build-multiarch.sh ghcr.io/ВАШ-ЛОГИН/tagwatch:latest --push
#         ./build-multiarch.sh tagwatch:latest            (только собрать, без публикации)
set -e
TAG="${1:-tagwatch:latest}"; shift || true
docker buildx inspect tagwatch-builder >/dev/null 2>&1 || docker buildx create --name tagwatch-builder >/dev/null
docker buildx build --builder tagwatch-builder \
  --platform linux/amd64,linux/arm64,linux/arm/v7 \
  -t "$TAG" "$@" "$(dirname "$0")"
