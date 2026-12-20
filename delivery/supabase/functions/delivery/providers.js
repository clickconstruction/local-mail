// SPDX-License-Identifier: MPL-2.0
import { Buffer } from "node:buffer";
import nodemailer from "npm:nodemailer@10.6.7";
import { digest, secret } from "./crypto.js";
import { address, check } from "./queue.js";

const ms = "https://login.microsoftonline.com/common/oauth2/v2.0";
const profiles = {
  microsoft: {
    authorize: ms + "/authorize",
    token: ms + "/token",
    scope: "offline_access User.Read Mail.Send",
    me: "https://graph.microsoft.com/v1.0/me?$select=id,mail,userPrincipalName",
  },
  google: {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    scope: "openid email https://www.googleapis.com/auth/gmail.send",
    me: "https://openidconnect.googleapis.com/v1/userinfo",
  },
};
const post = (body) => ({ method: "POST", body: new URLSearchParams(body) });
export function providers(env, db, crypt, http = fetch) {
  const callback = env.PUBLIC_URL + "/callback";
  async function request(url, options) {
    const r = await http(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    check(r.ok, 502);
    return r.json();
  }
  function app(provider) {
    check(Object.hasOwn(profiles, provider));
    const prefix = provider.toUpperCase();
    const id = env[prefix + "_CLIENT_ID"], key = env[prefix + "_CLIENT_SECRET"];
    check(id && key, 503);
    return { ...profiles[provider], id, key };
  }
  async function stash(data) {
    const code = secret();
    await db.query("insert into delivery.auth(state,box) values($1,$2)", [
      digest(code),
      crypt.seal(digest(code), data),
    ]);
    return code;
  }
  async function take(code) {
    check(typeof code === "string" && code.length === 43, 401);
    const [row] = await db.query(
      "delete from delivery.auth where state=$1 and expires>now() returning box",
      [digest(code)],
    );
    check(row, 401);
    return crypt.open(digest(code), row.box);
  }
  async function start(provider) {
    const config = app(provider);
    const verifier = secret();
    const state = await stash({ provider, verifier });
    return config.authorize + "?" + new URLSearchParams({
      response_type: "code",
      client_id: config.id,
      redirect_uri: callback,
      scope: config.scope,
      state,
      code_challenge: digest(verifier),
      code_challenge_method: "S256",
      ...(provider === "google"
        ? { access_type: "offline", prompt: "consent" }
        : { prompt: "select_account" }),
    });
  }
  async function exchange(provider, body) {
    const c = app(provider);
    return request(
      c.token,
      post({ client_id: c.id, client_secret: c.key, ...body }),
    );
  }
  async function authorize(state, code) {
    const { provider, verifier } = await take(state);
    check(verifier && code);
    const tokens = await exchange(provider, {
      grant_type: "authorization_code",
      code,
      redirect_uri: callback,
      code_verifier: verifier,
    });
    check(tokens.refresh_token && tokens.access_token, 401);
    const user = await request(app(provider).me, {
      headers: { Authorization: "Bearer " + tokens.access_token },
    });
    const google = provider === "google";
    if (google) check(user.email_verified, 401);
    const email = (google ? user.email : user.mail || user.userPrincipalName)
      ?.toLowerCase();
    const subject = google ? user.sub : user.id;
    check(
      address(email) && subject &&
        (env.MODE === "cloud" ||
          env.ALLOW_EMAILS?.toLowerCase().split(",").map((s) => s.trim())
            .includes(email)),
      403,
    );
    const owner = provider + ":" + subject;
    const pair = await stash({
      provider,
      email,
      owner,
      refresh: tokens.refresh_token,
    });
    return "Local Mail · " + email +
      "\n\nPaste this private, single-use code into Local Mail within 15 minutes.\n\n" +
      pair + "\n\nClose this tab after pairing. Never share this code.";
  }
  async function pair(code, account) {
    const { provider, email, owner, refresh } = await take(code);
    check(refresh && email === account, 403);
    const token = secret();
    await db.transaction(async (q) => {
      const [row] = await q(
        "insert into delivery.accounts(owner,email,provider,grant_box) values($1,$2,$3,$4) on conflict(owner) do update set grant_box=excluded.grant_box where delivery.accounts.email=excluded.email returning owner",
        [owner, email, provider, crypt.seal(owner, refresh)],
      );
      check(row, 409);
      await q("insert into delivery.devices(owner,digest) values($1,$2)", [
        owner,
        digest(token),
      ]);
    });
    return token;
  }
  async function submit(account, message, id) {
    const { email, provider, owner } = account;
    const content = {
      from: email,
      to: message.to,
      cc: message.cc ?? [],
      bcc: message.bcc ?? [],
      subject: message.subject,
      text: message.body,
      html: message.body_html || undefined,
      inReplyTo: message.in_reply_to || undefined,
      references: message.references || undefined,
      messageId: "<" + id + "@" + email.split("@")[1] + ">",
      disableFileAccess: true,
      disableUrlAccess: true,
    };
    if (provider === "smtp") {
      check(
        env.MODE === "self" && env.RUNTIME === "docker" &&
          env.SMTP_EMAIL?.toLowerCase() === email && env.SMTP_HOST &&
          env.SMTP_PASSWORD,
      );
      const transport = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT === "465" ? 465 : 587,
        secure: env.SMTP_PORT === "465",
        requireTLS: true,
        auth: { user: env.SMTP_USER || email, pass: env.SMTP_PASSWORD },
        connectionTimeout: 10000,
        socketTimeout: 30000,
        greetingTimeout: 10000,
      });
      const reply = await transport.sendMail(content);
      return reply.rejected?.length ? "uncertain" : "accepted";
    }
    let token;
    try {
      const result = await exchange(provider, {
        grant_type: "refresh_token",
        refresh_token: crypt.open(owner, account.grant_box),
      });
      token = result.access_token;
      if (!token) return "failed";
      if (result.refresh_token) {
        await db.query(
          "update delivery.accounts set grant_box=$1 where owner=$2 and grant_box=$3",
          [crypt.seal(owner, result.refresh_token), owner, account.grant_box],
        );
      }
    } catch {
      return "failed";
    }
    // Graph/Gmail take the envelope from the MIME headers. Only the provider sees Bcc.
    const { message: raw } = await nodemailer.createTransport({
      streamTransport: true,
      buffer: true,
      newline: "windows",
    }).sendMail({ ...content, keepBcc: true });
    const google = provider === "google";
    const r = await http(
      google
        ? "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"
        : "https://graph.microsoft.com/v1.0/me/sendMail",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(25000),
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": google ? "application/json" : "text/plain",
        },
        body: google
          ? JSON.stringify({ raw: Buffer.from(raw).toString("base64url") })
          : Buffer.from(raw).toString("base64"),
      },
    );
    await r.body?.cancel();
    return r.ok ? "accepted" : r.status >= 500 ? "uncertain" : "failed";
  }
  return { start, authorize, pair, submit };
}
