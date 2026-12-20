// SPDX-License-Identifier: MPL-2.0
import { check } from "./queue.js";

// Only the managed deployment uses Stripe. Recheck entitlement when accepting
// new work. Never withhold cancellation, or abandon mail already scheduled.
export function billing(env, db, http = fetch) {
  async function stripe(path, body, idempotency) {
    const r = await http("https://api.stripe.com/v1/" + path, {
      ...(body ? { method: "POST", body: new URLSearchParams(body) } : {}),
      headers: {
        Authorization: "Bearer " + env.STRIPE_SECRET,
        ...(idempotency ? { "Idempotency-Key": idempotency } : {}),
      },
      redirect: "error",
      signal: AbortSignal.timeout(9000),
    });
    check(r.ok, 502);
    return r.json();
  }
  async function active(account) {
    if (env.MODE !== "cloud") return true;
    if (!account.customer) return false;
    const result = await stripe(
      "subscriptions?" +
        new URLSearchParams({
          customer: account.customer,
          price: env.STRIPE_PRICE,
          status: "active",
          limit: "1",
        }),
    );
    return !!result.data.length;
  }
  async function checkout(account, manage) {
    check(env.MODE === "cloud");
    const back = env.PUBLIC_URL + "/return";
    if (manage) {
      check(account.customer);
      return stripe("billing_portal/sessions", {
        customer: account.customer,
        return_url: back,
      });
    }
    check(!await active(account), 409);
    const customer = account.customer ||
      (await stripe(
        "customers",
        { email: account.email },
        "customer-" + account.owner,
      )).id;
    if (!account.customer) {
      await db.query(
        "update delivery.accounts set customer=$1 where owner=$2",
        [customer, account.owner],
      );
    }
    return stripe("checkout/sessions", {
      customer,
      mode: "subscription",
      "line_items[0][price]": env.STRIPE_PRICE,
      "line_items[0][quantity]": "1",
      success_url: back,
      cancel_url: back,
    }, "checkout-" + customer + "-" + Math.floor(Date.now() / 1800000));
  }
  return { active, checkout };
}
