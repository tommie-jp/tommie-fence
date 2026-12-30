# syntax=docker/dockerfile:1
#
# fence-mcp の公開版 (Streamable HTTP) のイメージ。
#
# リポジトリの直下で作る (束にする材料が packages/ の各コアと examples にまたがるため):
#
#   docker build -f packages/fence-mcp/Dockerfile -t fence-mcp \
#     --build-arg GIT_HASH="$(git rev-parse --short=9 HEAD)" --build-arg GIT_DATE="$(git show -s --format=%cI HEAD)" .
#   docker run --rm -p 127.0.0.1:8787:8787 --memory=1536m fence-mcp
#
# 外へ出すのは、手前に置く HTTPS の中継 (Caddy や nginx) の仕事にする。README.ja.md の「公開版」を参照。

# ---- 束ねる ----
FROM node:22-trixie-slim AS build
WORKDIR /repo

# 依存は package-lock.json に書かれた版のまま入れる (npm ci)。入れるのは fence-mcp が束ねる分だけ。
# 版の行に出すコミット。.git を写さないので、外から渡す (日時は `git show -s --format=%cI HEAD`。無ければ出ない)。
ARG GIT_HASH=unknown
ARG GIT_DATE=
ENV FENCE_MCP_GIT_HASH=$GIT_HASH FENCE_MCP_GIT_DATE=$GIT_DATE
COPY . .
RUN npm ci --workspace fence-mcp --include-workspace-root=false \
 && npm run build --workspace fence-mcp -- --production

# KiCad の公式の記号 (約 23,000 個) の置き場を作る。版を固定した公式ライブラリ (約 12 MB) を gitlab.com から取り、
# 中身の指紋を確かめ、1 記号 1 ファイルに開いて (約 280 MB)、索引 (約 33 MB) を作る。
# **取れない・指紋が違う・作った物から引けないときは、ここでビルドが落ちる** (ライブラリの欠けたイメージを作らない)。
# 索引は置き場を絶対パスで覚えるので、次の段でも同じ道 (/app/kicad) に写す。
RUN node packages/fence-mcp/dist/kicad-library.cjs /app/kicad \
 && cp packages/kicad-symbols/LICENSE.md /app/kicad/LICENSE.md

# 走らせるのに要る依存だけに入れ直す (束に入らない sharp。版は同じ package-lock.json)。
# npm は各コアへのリンクと空のフォルダを残すので、それは消す (次の段へは node_modules だけを運ぶ)。
RUN npm ci --omit=dev --workspace fence-mcp --include-workspace-root=false \
 && find node_modules -maxdepth 1 -type l -delete \
 && find node_modules -mindepth 1 -maxdepth 2 -type d -empty -delete

# ---- 走らせる ----
# ngspice は trixie-backports の 47 を入れる (trixie そのものは 44)。CI の同じ版の試験 (ci.yml の ngspice) と揃える。
FROM node:22-trixie-slim

# 図の中の字 (PNG に焼くとき fontconfig が探す)。回路図の字も Noto Sans CJK JP。
# ngspice は fence_simulate が使う (無くても束の中の WebAssembly 版で回るが、遅くメモリも食う)。
# backports の版は進むので、47 でなくなったらここで落とす (試していない版を黙って公開しない)。
RUN echo 'deb http://deb.debian.org/debian trixie-backports main' > /etc/apt/sources.list.d/backports.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends fontconfig fonts-noto-cjk ngspice/trixie-backports \
 && ngspice --version | grep -q 'ngspice-47' \
 && rm -rf /var/lib/apt/lists/* \
 && fc-cache -f

# 置き方はリポジトリと同じにする (dist/http.cjs が node-tikzjax と sharp を上の node_modules から探す)。
WORKDIR /app
COPY --from=build /repo/node_modules ./node_modules
COPY --from=build /repo/packages/fence-mcp/package.json /repo/packages/fence-mcp/LICENSE ./packages/fence-mcp/
COPY --from=build /repo/packages/fence-mcp/dist ./packages/fence-mcp/dist
# KiCad の公式の記号 (CC-BY-SA 4.0。出どころとライセンスは同じフォルダの NOTICE.md と LICENSE.md)。
COPY --from=build /app/kicad ./kicad

# コンテナの中では全部の口で待つ (外から届くかは `docker run -p` と手前の中継が決める)。
# FENCE_MCP_SIM は、入れてある ngspice だけを使う (WebAssembly 版はメモリの上限を切れない)。
# MALLOC_ARENA_MAX は glibc が確保するメモリの置き場を絞る (測った所、常駐が約 50 MB 減った)。
# FENCE_MCP_KICAD は、KiCad の公式の記号を引くフォルダ (上で写した物。引けなければ起きずに止まる)。
ENV NODE_ENV=production \
    FENCE_MCP_HOST=0.0.0.0 \
    FENCE_MCP_PORT=8787 \
    FENCE_MCP_SIM=process \
    FENCE_MCP_KICAD=/app/kicad \
    MALLOC_ARENA_MAX=2

# root では走らせない (node:* のイメージに入っている一般ユーザー)。
USER node
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.FENCE_MCP_PORT || 8787) + '/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

CMD ["node", "packages/fence-mcp/dist/http.cjs"]
