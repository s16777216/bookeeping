# syntax=docker/dockerfile:1.7
FROM alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf AS fetch

ARG PB_VERSION=0.40.6
ARG PB_SHA256_AMD64=0e1f609158ed945f809f8a02ae012aa0427129c66ebb63c1aee76f2c0309373f
ARG PB_SHA256_ARM64=d22c66ceb67ca92b7d767f36d826e848a276bcfa3c197ead20bf87c42208984f

RUN set -eu; \
    case "$(uname -m)" in \
      x86_64) arch=amd64; sha="${PB_SHA256_AMD64}" ;; \
      aarch64) arch=arm64; sha="${PB_SHA256_ARM64}" ;; \
      *) echo "unsupported arch: $(uname -m)" >&2; exit 1 ;; \
    esac; \
    wget -q -O /tmp/pocketbase.zip "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${arch}.zip"; \
    echo "${sha}  /tmp/pocketbase.zip" | sha256sum -c -; \
    unzip -q /tmp/pocketbase.zip pocketbase -d /tmp; \
    chmod +x /tmp/pocketbase

FROM alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf

RUN apk add --no-cache ca-certificates \
    && adduser -D -u 10001 pocketbase \
    && mkdir /pb_data \
    && chown pocketbase:pocketbase /pb_data

COPY --from=fetch /tmp/pocketbase /usr/local/bin/pocketbase
COPY pb_hooks /pb_hooks
COPY pb_migrations /pb_migrations
COPY entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod 755 /usr/local/bin/entrypoint.sh

USER pocketbase
VOLUME /pb_data
EXPOSE 8090
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=3 \
  CMD wget --quiet --spider http://127.0.0.1:8090/api/health || exit 1

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
