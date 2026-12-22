# The tools backups and restores need, pinned, so GitHub's runners and whoever is restoring use the
# same versions and install nothing. pg_dump's major version must be at least the server's.
FROM public.ecr.aws/docker/library/postgres:17-alpine@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325

ARG TARGETARCH
ARG AGE_VERSION=1.4.0
ARG RCLONE_VERSION=1.76.1

# To update either, change its version and copy both checksums from its GitHub release.
RUN set -eu; \
  case "$TARGETARCH" in \
    amd64) \
      age_sha=63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd; \
      rclone_sha=76e009a1d5d9325eeec3f9e0f6140c48f7b06a8cc66cec4d8ce8f1024ffa6c31 ;; \
    arm64) \
      age_sha=2d6f8a8c3eb30f365103993601a71fce71e57eeccf6a4c43c42192f899eab436; \
      rclone_sha=3eef4b7ed3f71f9d8c37ab63939caafb35f61441819bb91c53b4ce5c1181c698 ;; \
    *) echo "unsupported architecture: $TARGETARCH"; exit 1 ;; \
  esac; \
  cd /tmp; \
  wget -q -O age.tar.gz "https://github.com/FiloSottile/age/releases/download/v${AGE_VERSION}/age-v${AGE_VERSION}-linux-${TARGETARCH}.tar.gz"; \
  wget -q -O rclone.zip "https://github.com/rclone/rclone/releases/download/v${RCLONE_VERSION}/rclone-v${RCLONE_VERSION}-linux-${TARGETARCH}.zip"; \
  echo "$age_sha  age.tar.gz" | sha256sum -c -; \
  echo "$rclone_sha  rclone.zip" | sha256sum -c -; \
  tar -xzf age.tar.gz; \
  unzip -q rclone.zip; \
  mv age/age age/age-keygen "rclone-v${RCLONE_VERSION}-linux-${TARGETARCH}/rclone" /usr/local/bin/; \
  rm -rf /tmp/*

# Supabase's public root certificate, which proves we're talking to Supabase. Expires 2031-04-26.
COPY supabase-ca.crt /etc/supabase-ca.crt

ENTRYPOINT []
