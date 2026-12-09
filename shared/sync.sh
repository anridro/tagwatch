#!/bin/sh
# Копирует общий код в расширение и Docker-версию. Веб-страница (docs/index.html) содержит его встроенным: обновите вручную.
cd "$(dirname "$0")"
cp io.js view.js dl.js ../extension/src/
cp io.js view.js dl.js ../docker/app/public/
