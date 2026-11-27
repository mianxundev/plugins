#!/bin/bash
# 拉取 Operit 宿主类型声明（25 个 .d.ts）到仓库根目录的 ./types
# 这些是 Operit 官方文件，不随本仓库提交；clone 后跑一次即可编译。
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BASE="https://raw.githubusercontent.com/AAswordman/Operit/dev/examples/types"
FILES="android chat compose-dsl compose-dsl.material3.generated core cryptojs ffmpeg files index java-bridge jimp material-icons memory network okhttp pako quickjs-runtime results software_settings system tasker tool-types toolpkg ui workflow"

mkdir -p "$ROOT/types"
ok=0
fail=0
for f in $FILES; do
    if curl -sSf -m 30 -o "$ROOT/types/${f}.d.ts" "$BASE/${f}.d.ts"; then
        ok=$((ok + 1))
    else
        echo "[types] 拉取失败: ${f}.d.ts" >&2
        fail=$((fail + 1))
    fi
done

echo "[types] 成功 ${ok} 个，失败 ${fail} 个 -> ${ROOT}/types"
[ "$fail" -eq 0 ] || exit 1