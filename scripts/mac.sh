# Mac 启动命令共用环境
set -eu
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'process.exit(typeof require("node:zlib").zstdDecompressSync === "function" ? 0:1)' ; then
  echo "请安装 Node.js 22.15 或更新的 LTS 版本，再重新运行。"
  echo "https://nodejs.org/zh-cn/download"
  exit 1
fi
ensure_packages() {
  if ! node -e 'require("sharp"); require("kiwi-schema"); require("esbuild").transformSync("1+1")' >/dev/null 2>&1 ; then
    echo "当前环境尚未安装构建依赖，正在按项目锁文件安装。"
    npm ci --no-audit --no-fund
  fi
}
