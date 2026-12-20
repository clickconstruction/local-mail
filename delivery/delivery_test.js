// SPDX-License-Identifier: MPL-2.0
import { PGlite } from "npm:@electric-sql/pglite@0.6.3";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { service } from "./supabase/functions/delivery/service.js";
import { secret } from "./supabase/functions/delivery/crypto.js";
const email = "sender@example.test";
const env = {
  MODE: "self",
  PUBLIC_URL: "https://delivery.example.test",
  DELIVERY_KEY: "ab".repeat(32),
  ALLOW_EMAILS: email,
  CRON_SECRET: secret(),
  MICROSOFT_CLIENT_ID: "test",
  MICROSOFT_CLIENT_SECRET: "test",
  GOOGLE_CLIENT_ID: "test",
  GOOGLE_CLIENT_SECRET: "test",
};
const message = {
  to: ["one@example.test"],
  cc: ["two@example.test"],
  bcc: ["private@example.test"],
  subject: "Sample note",
  body: "Simulated email",
  body_html: "<p>Sample</p>",
  in_reply_to: "<thread@example.test>",
};
const newJob = () => ({
  message,
  send_at: new Date(Date.now() + 600000).toISOString(),
  request_id: crypto.randomUUID(),
});
const send = (app, path, token, body = {}) =>
  app.handle(
    new Request(env.PUBLIC_URL + "/" + path, {
      method: "POST",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: JSON.stringify({ account_email: email, ...body }),
    }),
  );
async function must(response, expected = 200) {
  const res = await response;
  assert.equal(res.status, expected);
  return res.ok ? res.json() : null;
}
async function pair(app, provider = "microsoft") {
  const start = await app.handle(
    new Request(env.PUBLIC_URL + "/authorize?provider=" + provider),
  );
  assert.equal(start.status, 303);
  const location = new URL(start.headers.get("location"));
  assert.equal(location.searchParams.get("code_challenge_method"), "S256");
  const callback = env.PUBLIC_URL + "/callback?code=test&state=" +
    location.searchParams.get("state");
  const code =
    (await (await app.handle(new Request(callback))).text()).split("\n\n")[2];
  assert.equal((await app.handle(new Request(callback))).status, 401);
  const { token } = await must(send(app, "pair", null, { code }));
  await must(send(app, "pair", null, { code }), 401);
  return token;
}
Deno.test("Delivery with disposable PostgreSQL, fake providers and no network", async (t) => {
  const pg = new PGlite();
  try {
    await pg.exec(
      await Deno.readTextFile(
        new URL(
          "./supabase/migrations/202612170001_delivery.sql",
          import.meta.url,
        ),
      ),
    );
    const wrap = (p) => async (sql, params = []) =>
      (await p.query(sql, params)).rows;
    const db = {
      query: wrap(pg),
      transaction: (fn) => pg.transaction((tx) => fn(wrap(tx))),
    };
    let active = false;
    const sent = [];
    const http = (url, opts) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/token")) {
        return Response.json({
          access_token: "access",
          refresh_token: "test-refresh-token",
        });
      }
      if (u.pathname.endsWith("/me")) {
        return Response.json({ id: "test-id", mail: email });
      }
      if (u.pathname.endsWith("/userinfo")) {
        return Response.json({ sub: "test-id", email, email_verified: true });
      }
      if (
        u.pathname.endsWith("/sendMail") ||
        u.pathname.endsWith("/messages/send")
      ) {
        sent.push(
          Buffer.from(
            opts.body.startsWith("{") ? JSON.parse(opts.body).raw : opts.body,
            "base64",
          ).toString(),
        );
        return new Response(null, { status: 202 });
      }
      if (u.pathname.endsWith("/customers")) {
        return Response.json({ id: "cus_1" });
      }
      if (u.pathname.endsWith("/subscriptions")) {
        return Response.json({ data: active ? [{}] : [] });
      }
      if (u.pathname.endsWith("/sessions")) {
        return Response.json({ url: "https://checkout.stripe.com/test" });
      }
      throw new Error("Unexpected HTTP call");
    };
    const app = service(env, db, http);
    const token = await pair(app);
    const other = await pair(app, "google");
    const go = (op, b = {}, code = 200) => must(send(app, op, token, b), code);
    const due = () =>
      db.query(
        "update delivery.jobs set due=now()-interval '1 minute' where status='scheduled'",
      );
    await t.step(
      "pairing, mailbox boundaries, cron and heartbeat",
      async () => {
        await go("status", { account_email: "other@example.test" }, 401);
        await go("tick", {}, 401);
        await go("schedule", newJob(), 503);
        await must(send(app, "tick", env.CRON_SECRET));
        assert((await go("status")).healthy);
        await go("schedule", {
          ...newJob(),
          message: { ...message, to: ["bad"] },
        }, 400);
        await go("schedule", {
          ...newJob(),
          send_at: new Date(0).toISOString(),
        }, 409);
      },
    );
    await t.step(
      "idempotent schedule, encrypted storage, private list, edit and cancel",
      async () => {
        const body = newJob();
        const { id } = await go("schedule", body);
        assert.equal((await go("schedule", body)).id, id);
        await go("schedule", {
          ...body,
          message: { ...message, subject: "other" },
        }, 409);
        assert.equal((await go("list"))[0].message, undefined);
        assert.deepEqual(
          (await go("list", { details: true }))[0].message,
          message,
        );
        assert.deepEqual(await must(send(app, "list", other)), []);
        await must(send(app, "cancel", other, { id }), 409);
        await go("disconnect", {}, 409);
        assert(
          !JSON.stringify(await db.query("select * from delivery.jobs"))
            .includes("Simulated email"),
        );
        assert(
          !JSON.stringify(await db.query("select * from delivery.accounts"))
            .includes("test-refresh-token"),
        );
        const updated = await go("schedule", { ...newJob(), replace: id });
        await go("cancel", { id }, 409);
        await go("cancel", { id: updated.id });
        assert.deepEqual(await go("list"), []);
      },
    );
    await t.step(
      "new worker after client closes, two competing ticks, Graph and Gmail MIME",
      async () => {
        await go("schedule", newJob());
        await must(send(app, "schedule", other, newJob()));
        await app.tick();
        assert.equal(sent.length, 0);
        await due();
        const restarted = service(env, db, http);
        await Promise.all([app.tick(), restarted.tick()]);
        assert.equal(sent.length, 2);
        for (const mime of sent) {
          assert.match(mime, /Bcc: private@example.test/i);
          assert.match(mime, /In-Reply-To: <thread@example.test>/i);
        }
        assert.equal(
          (await db.query("select 1 from delivery.jobs where box is not null"))
            .length,
          0,
        );
      },
    );
    await t.step(
      "ambiguous delivery is never retried or silently cancelled",
      async () => {
        let attempts = 0;
        const failing = service(env, db, http, () => {
          attempts++;
          throw Error("timeout");
        });
        const { id } = await go("schedule", newJob());
        await due();
        await failing.tick();
        await failing.tick();
        assert.equal(attempts, 1);
        assert.equal((await go("list"))[0].status, "uncertain");
        await go("cancel", { id });
      },
    );
    await t.step(
      "cloud blocks unpaid submissions and allows cancellation after lapse",
      async () => {
        const cloud = service(
          {
            ...env,
            MODE: "cloud",
            STRIPE_SECRET: "test",
            STRIPE_PRICE: "price_test",
          },
          db,
          http,
        );
        await must(send(cloud, "schedule", token, newJob()), 402);
        assert.equal(
          (await must(send(cloud, "checkout", token))).url,
          "https://checkout.stripe.com/test",
        );
        active = true;
        const { id } = await must(send(cloud, "schedule", token, newJob()));
        active = false;
        await must(send(cloud, "cancel", token, { id }));
        await go("disconnect");
        await go("status", {}, 401);
      },
    );
  } finally {
    await pg.close();
  }
});
