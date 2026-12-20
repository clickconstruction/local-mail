// SPDX-License-Identifier: MPL-2.0
import { digest } from "./crypto.js";
export class Refused extends Error {
  constructor(status = 400) {
    super("Request refused");
    this.status = status;
  }
}
export const check = (ok, code) => {
  if (!ok) throw new Refused(code);
};
export const address = (x) =>
  typeof x === "string" &&
  /^[^\s,;<>@"\\:]+@[^\s,;<>@"\\:]+\.[^\s,;<>@"\\:]+$/.test(x) &&
  x.length <= 254;
function validate(m) {
  check(
    m && Array.isArray(m.to) && m.to.length &&
      [m.cc, m.bcc].every((x) => x == null || Array.isArray(x)),
  );
  const all = [...m.to, ...(m.cc ?? []), ...(m.bcc ?? [])];
  check(all.length <= 100 && all.every(address));
  check([m.subject, m.body].every((x) => typeof x === "string" && x.trim()));
  check(m.body_html == null || typeof m.body_html === "string");
  for (const field of [m.subject, m.references, m.in_reply_to]) {
    check(
      field == null ||
        (typeof field === "string" && field.length <= 8192 &&
          !/[\r\n\0]/.test(field)),
    );
  }
  check(
    Object.keys(m).every((k) =>
      [
        "subject",
        "to",
        "cc",
        "bcc",
        "body",
        "body_html",
        "in_reply_to",
        "references",
      ].includes(k)
    ),
  );
}

export function queue(db, crypt, submit) {
  async function healthy() {
    const [row] = await db.query(
      "select 1 from delivery.worker where seen > now()-interval '3 minutes'",
    );
    return !!row;
  }
  async function schedule(
    owner,
    { send_at, request_id, replace, message },
    device,
  ) {
    validate(message);
    check(
      typeof request_id === "string" &&
        /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(request_id),
    );
    check(replace == null || (Number.isSafeInteger(replace) && replace > 0));
    const due = Date.parse(send_at);
    check(Number.isFinite(due) && due < Date.now() + 366 * 86400000);
    const fingerprint = digest(JSON.stringify([message, due, replace ?? null]));
    return await db.transaction(async (q) => {
      await q("select owner from delivery.accounts where owner=$1 for update", [
        owner,
      ]);
      // Recheck after the account lock in case disconnect won the race.
      if (device) {
        check(
          (await q(
            "select 1 from delivery.devices where owner=$1 and digest=$2",
            [owner, device],
          )).length,
          401,
        );
      }
      const [prior] = await q(
        "select * from delivery.jobs where owner=$1 and request_id=$2",
        [owner, request_id],
      );
      if (prior) {
        check(
          prior.fingerprint === fingerprint && prior.status === "scheduled",
          409,
        );
        return { scheduled: true, id: prior.id };
      }
      const [limit] = await q(
        "select count(*) as n from delivery.jobs where owner=$1 and updated>now()-interval '24 hours'",
        [owner],
      );
      check(Number(limit.n) < 200, 429);
      if (replace != null) {
        const [old] = await q(
          "update delivery.jobs set status='cancelled',box=null,updated=now() where owner=$1 and id=$2 and status='scheduled' returning id",
          [owner, replace],
        );
        check(old, 409);
      }
      const [job] = await q(
        "insert into delivery.jobs(owner,request_id,fingerprint,due,box) select $1,$2,$3,$4::timestamptz,$5 where $4::timestamptz > clock_timestamp() returning id",
        [
          owner,
          request_id,
          fingerprint,
          new Date(due).toISOString(),
          crypt.seal(owner + ":" + request_id.toLowerCase(), message),
        ],
      );
      check(job, 409);
      return { scheduled: true, id: job.id };
    });
  }
  async function list(owner, details) {
    const rows = await db.query(
      "select id,request_id,due,status,case when $2::boolean then box end as box from delivery.jobs where owner=$1 and status not in ('accepted','cancelled') order by due,id",
      [owner, details],
    );
    return rows.map((row) => ({
      id: row.id,
      at: new Date(row.due).getTime(),
      status: row.status,
      ...(details
        ? { message: crypt.open(owner + ":" + row.request_id, row.box) }
        : {}),
    }));
  }
  async function cancel(owner, id) {
    const [removed] = await db.query(
      "update delivery.jobs set status='cancelled',box=null,updated=now() where owner=$1 and id=$2 and status in ('scheduled','failed','uncertain') returning id",
      [owner, id],
    );
    check(removed, 409);
    return { removed: true };
  }

  async function tick() {
    await db.query(
      "insert into delivery.worker values(true,now()) on conflict(singleton) do update set seen=now()",
    );
    await db.query("delete from delivery.auth where expires<now()");
    // Never resubmit after a crash between the provider accepting and our commit.
    await db.query(
      "update delivery.jobs set status='uncertain',updated=now() where status='sending' and updated<now()-interval '5 minutes'",
    );
    await db.query(
      "delete from delivery.jobs where status in ('accepted','cancelled') and updated<now()-interval '370 days'",
    );
    const start = Date.now();
    for (let i = 0; i < 20 && Date.now() - start < 35000; i++) {
      const [job] = await db.query(
        "update delivery.jobs set status='sending',updated=now() where id=(select id from delivery.jobs where status='scheduled' and due<=now() order by due,id for update skip locked limit 1) returning *",
      );
      if (!job) break;
      let status = "failed";
      try {
        const message = crypt.open(job.owner + ":" + job.request_id, job.box);
        const [account] = await db.query(
          "select * from delivery.accounts where owner=$1",
          [job.owner],
        );
        status = await submit(account, message, job.request_id);
      } catch {
        status = "uncertain";
      }
      await db.query(
        "update delivery.jobs set status=$2,box=case when $2='accepted' then null else box end,updated=now() where id=$1 and status='sending'",
        [job.id, status],
      );
    }
  }
  return { healthy, schedule, list, cancel, tick };
}
