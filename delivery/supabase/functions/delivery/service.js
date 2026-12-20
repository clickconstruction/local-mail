// SPDX-License-Identifier: MPL-2.0
import { cipher, digest, matches } from "./crypto.js";
import { address, check, queue, Refused } from "./queue.js";
import { providers } from "./providers.js";
import { billing } from "./billing.js";

const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
};
const text = (body, status = 200) => new Response(body, { status, headers });
const json = (data) => Response.json(data, { headers });
async function read(req) {
  check(
    req.headers.get("content-type")?.startsWith("application/json") && req.body,
  );
  const decoder = new TextDecoder();
  let size = 0, body = "";
  for await (const chunk of req.body) {
    size += chunk.length;
    check(size <= 1024 * 1024, 413);
    body += decoder.decode(chunk, { stream: true });
  }
  try {
    return JSON.parse(body + decoder.decode());
  } catch {
    throw new Refused();
  }
}

export function service(env, db, http = fetch, override) {
  check(["self", "cloud"].includes(env.MODE) && env.CRON_SECRET?.length >= 32);
  check(/^https:\/\//.test(env.PUBLIC_URL) && !env.PUBLIC_URL.endsWith("/"));
  if (env.MODE === "cloud") check(env.STRIPE_SECRET && env.STRIPE_PRICE);
  const crypt = cipher(env.DELIVERY_KEY);
  const auth = providers(env, db, crypt, http);
  const bill = billing(env, db, http);
  const jobs = queue(db, crypt, override || auth.submit);
  async function handle(req) {
    const url = new URL(req.url);
    const op = url.pathname.split("/").pop();
    const params = url.searchParams;
    if (req.method === "GET") {
      if (op === "authorize") {
        const location = await auth.start(params.get("provider"));
        return new Response(null, {
          status: 303,
          headers: { ...headers, location },
        });
      }
      if (op === "callback") {
        return text(
          await auth.authorize(params.get("state"), params.get("code")),
        );
      }
      if (op === "return") {
        return text(
          "Return to Local Mail and click Check connection to confirm subscription status.",
        );
      }
      return text("Local Mail delivery service", 200);
    }
    check(req.method === "POST", 405);
    const token = req.headers.get("authorization")?.match(
      /^Bearer ([A-Za-z0-9_-]+)$/,
    )?.[1];
    if (op === "tick") {
      check(matches(token, env.CRON_SECRET), 401);
      await jobs.tick();
      return json({ ok: true });
    }
    const body = await read(req);
    check(address(body?.account_email));
    const email = body.account_email.toLowerCase();
    if (op === "pair") {
      return json({ token: await auth.pair(body.code, email) });
    }
    check(token?.length >= 32, 401);
    let account;
    const smtp = env.MODE === "self" && env.RUNTIME === "docker" &&
      matches(token, env.SMTP_DEVICE_KEY);
    if (smtp) {
      check(
        email === env.SMTP_EMAIL?.toLowerCase() && env.SMTP_HOST &&
          env.SMTP_PASSWORD,
        403,
      );
      [account] = await db.query(
        "insert into delivery.accounts(owner,email,provider) values($1,$2,'smtp') on conflict(owner) do update set email=excluded.email returning *",
        ["smtp:" + email, email],
      );
    } else {
      [account] = await db.query(
        "select a.* from delivery.accounts a join delivery.devices d using(owner) where d.digest=$1 and a.email=$2",
        [digest(token), email],
      );
      check(account, 401);
    }
    const owner = account.owner;
    switch (op) {
      case "status":
        return json({
          email,
          mode: env.MODE,
          healthy: await jobs.healthy(),
          active: await bill.active(account),
        });
      case "checkout":
      case "portal":
        return json({
          url: (await bill.checkout(account, op === "portal")).url,
        });
      case "list":
        return json(await jobs.list(owner, body.details === true));
      case "cancel":
        return json(await jobs.cancel(owner, body.id));
      case "schedule":
        check(await jobs.healthy(), 503);
        check(await bill.active(account), 402);
        return json(
          await jobs.schedule(owner, body, smtp ? null : digest(token)),
        );
      case "disconnect":
        await db.transaction(async (q) => {
          await q(
            "select owner from delivery.accounts where owner=$1 for update",
            [owner],
          );
          check(
            !(await q(
              "select 1 from delivery.jobs where owner=$1 and status not in ('accepted','cancelled') limit 1",
              [owner],
            )).length,
            409,
          );
          if (!smtp) {
            await q("delete from delivery.devices where digest=$1", [
              digest(token),
            ]);
            await q(
              "update delivery.accounts set grant_box=null where owner=$1 and not exists(select 1 from delivery.devices where owner=$1)",
              [owner],
            );
          }
        });
        return json({ removed: true });
      default:
        throw new Refused(404);
    }
  }
  return {
    tick: jobs.tick,
    async handle(req) {
      try {
        return await handle(req);
      } catch (e) {
        return text(
          "Local Mail could not complete this request.",
          e instanceof Refused ? e.status : 500,
        );
      }
    },
  };
}
