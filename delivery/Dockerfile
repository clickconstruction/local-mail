FROM denoland/deno:2.9.9
WORKDIR /app
COPY --chown=deno:deno supabase/functions/delivery/ ./delivery/
COPY --chown=deno:deno deno.lock .
USER deno
RUN deno cache --frozen --lock=deno.lock delivery/index.ts
EXPOSE 9488
CMD ["run","--cached-only","--lock=deno.lock","--frozen","--allow-env","--allow-net","--allow-read=/app,/deno-dir,/etc/ssl","delivery/index.ts"]
