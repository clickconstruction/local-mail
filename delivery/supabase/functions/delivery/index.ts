// SPDX-License-Identifier: MPL-2.0
import postgres from "npm:postgres@3.4.7";
import { service } from "./service.js";

const env = Deno.env.toObject();
const dbURL = env.DELIVERY_DATABASE_URL || env.SUPABASE_DB_URL;
if (!dbURL) throw Error("Missing delivery database connection");
const sql = postgres(dbURL, {
  prepare: false,
  max: 3,
  idle_timeout: 10,
  connect_timeout: 8,
});
const query = (client: any) => (statement: string, parameters: any[] = []) =>
  client.unsafe(statement, parameters);
const app = service(env, {
  query: query(sql),
  transaction: (fn: any) => sql.begin((tx) => fn(query(tx))),
});
if (env.RUNTIME === "docker") {
  async function run() {
    try {
      await app.tick();
    } catch {
      console.error("Delivery check failed");
    } finally {
      setTimeout(run, 10000);
    }
  }
  void run();
}
Deno.serve({
  port: Number(env.PORT || 9488),
  hostname: env.BIND_HOST || "0.0.0.0",
}, app.handle);
