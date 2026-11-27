#!/bin/bash
# 构建一个组件：<组件目录>/src/*.ts -> dist/*.js -> <组件目录>/<toolpkg_id>.toolpkg
# 用法：bash tools/build.sh <组件目录名>
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NAME="${1:-}"

if [ -z "$NAME" ]; then
    echo "用法: bash tools/build.sh <组件目录名>" >&2
    echo "现有组件:" >&2
    for d in "$ROOT"/*/; do
        [ -f "$d/manifest.json" ] && echo "  - $(basename "$d")" >&2
    done
    exit 1
fi

DIR="$ROOT/$NAME"
if [ ! -d "$DIR" ] || [ ! -f "$DIR/manifest.json" ]; then
    echo "[build] 没有这个组件或缺少 manifest.json: $NAME" >&2
    exit 1
fi

cd "$DIR" || exit 1

if [ ! -x ./node_modules/.bin/tsc ]; then
    echo "[build] 缺少 tsc，先执行：cd $NAME && npm install" >&2
    exit 1
fi

echo "[build] tsc"
./node_modules/.bin/tsc || exit 1

echo "[build] 组装 build/"
rm -rf build
mkdir -p build/packages
cp manifest.json build/
cp src/main.js build/main.js
cp dist/*.js build/packages/

if [ ! -f build/main.js ]; then
    echo "[build] 缺少 build/main.js（必须导出 registerToolPkg）" >&2
    exit 1
fi

echo "[build] 打包"
python3 -c "import json,os,zipfile;m=json.load(open('manifest.json'));out=m['toolpkg_id']+'.toolpkg';z=zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED);[z.write(os.path.join(r,f),os.path.relpath(os.path.join(r,f),'build')) for r,d,fs in os.walk('build') for f in sorted(fs)];z.close();print('[build] 输出',os.path.join(os.getcwd(),out),os.path.getsize(out),'字节')"