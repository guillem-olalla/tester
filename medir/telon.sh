#!/usr/bin/env bash
# Tapa el banco mientras trabajan los agentes: monta carpetas vacías y de solo lectura encima de todo lo que lo cuenta
# (banco, tests, referencias, mediciones, historial de git y lo que se le pase). También vacía a la vista los README y
# CONTRIBUIR.md, que dicen que hay un banco. AGENTS.md y CLAUDE.md no lo dicen: Claude Code se los enseña a cada agente, y
# los lee al arrancar la sesión, antes de que haya telón. No borra nada: al subir, vuelve a estar.
#   medir/telon.sh baja [carpeta…]    tapa, y guarda a un lado una vista sin tapar para quien dirige
#   medir/telon.sh mira               dice si está tapado de verdad
#   medir/telon.sh detras <orden…>    ejecuta una orden en la vista sin tapar (solo quien dirige; el auditor anula a un agente que lo use)
#   medir/telon.sh sube               destapa
# Evita accidentes. No es una caja fuerte: los agentes corren con el mismo usuario. Por eso medir/auditar.mjs revisa después
# cada orden que han dado y anula la pasada si han usado algo distinto de su única herramienta.
set -euo pipefail
raiz=$(cd "$(dirname "$0")/.." && pwd); estado=/run/tester-telon
propias=("$raiz/banco" "$raiz/test" "$raiz/referencias" "$raiz/mediciones" "$raiz/ejemplo" "$raiz/.git")
textos=("$raiz/README.md" "$raiz/README.es.md" "$raiz/CONTRIBUIR.md"); vacio=/run/tester-telon.vacio
case "${1:-}" in
  baja)
    [ -e "$estado" ] && { echo "ya está bajado"; exit 1; }
    shift; setsid unshare -m --propagation private sleep infinity > /dev/null 2>&1 < /dev/null &
    echo $! > "$estado"; sleep 0.3
    for d in "${propias[@]}" "$@"; do [ -d "$d" ] || continue; mount -t tmpfs -o ro,size=4k telon "$d"; echo "$d" >> "$estado"; done
    : > "$vacio"; for f in "${textos[@]}"; do [ -f "$f" ] || continue; mount --bind -o ro "$vacio" "$f"; echo "$f" >> "$estado"; done
    exec "$0" mira ;;
  mira)
    [ -e "$estado" ] || { echo "no está bajado"; exit 1; }
    tail -n +2 "$estado" | while read -r d; do
      if [ -d "$d" ]; then [ -z "$(ls -A "$d")" ]; else [ ! -s "$d" ]; fi || { echo "SE VE: $d"; exit 1; }; done
    echo "tapado: $(($(wc -l < "$estado") - 1)) sitios" ;;
  detras) shift; exec nsenter -t "$(head -1 "$estado")" -m -- env -C "$PWD" "$@" ;;
  sube)
    tail -n +2 "$estado" | while read -r d; do umount "$d"; done
    kill "$(head -1 "$estado")"; rm -f "$estado" "$vacio"; echo "destapado" ;;
  *) sed -n 2,11p "$0"; exit 1 ;;
esac
