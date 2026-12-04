import test from "node:test";
import assert from "node:assert/strict";
import { MESSAGE as T, PROTOCOL_VERSION as V, createBridgeHandler, authMessage } from "../src/bridge.js";

const ORIGIN = "https://example.com";
const parent = { name: "parent" }, stranger = { name: "other window" };
function setup(overrides = {}) {
  const sent = []; let signedOut = 0;
  const handler = createBridgeHandler({ origin: ORIGIN, parent, post: (m) => sent.push(m), getUser: () => ({ uid: "u1" }),
    getToken: async (force) => ({ token: force ? "fresh" : "tok", expiresAt: 123 }), signOut: async () => { signedOut++; }, ...overrides });
  return { handler, sent, signedOut: () => signedOut };
}
const ev = (data, o = {}) => ({ origin: ORIGIN, source: parent, data, ...o });

test("answers only the embedding parent on the same origin", async () => {
  const { handler, sent } = setup();
  await handler(ev({ type: T.GET_TOKEN, id: "1" }, { origin: "https://evil.com" }));
  await handler(ev({ type: T.GET_TOKEN, id: "2" }, { source: stranger }));          // e.g. a popup or sibling frame
  await handler(ev({ type: T.GET_TOKEN, id: "3" }, { origin: "null" }));            // sandboxed frames
  assert.deepEqual(sent, []);
  await handler(ev({ type: T.GET_TOKEN, id: "4" }));
  assert.deepEqual(sent, [{ v: V, type: T.TOKEN, id: "4", ok: true, token: "tok", expiresAt: 123 }]);
});

test("forceRefresh only when exactly true; hello returns user without token; garbage ignored", async () => {
  const { handler, sent } = setup();
  await handler(ev({ type: T.GET_TOKEN, id: "a", forceRefresh: "true" })); await handler(ev({ type: T.GET_TOKEN, id: "b", forceRefresh: true }));
  assert.deepEqual(sent.map((m) => m.token), ["tok", "fresh"]);
  sent.length = 0;
  await handler(ev({ type: T.HELLO })); assert.deepEqual(sent, [{ v: V, type: T.AUTH, user: { uid: "u1" } }]);
  sent.length = 0;
  for (const d of [null, "str", 5, {}, { type: 5 }, { type: T.GET_TOKEN }, { type: T.GET_TOKEN, id: "x".repeat(65) }, { type: "other", id: "1" }]) await handler(ev(d));
  assert.deepEqual(sent, []);
});

test("signed out -> ok:false; sign out works; errors never leak details", async () => {
  const a = setup({ getToken: async () => null }); await a.handler(ev({ type: T.GET_TOKEN, id: "1" }));
  assert.deepEqual(a.sent[0], { v: V, type: T.TOKEN, id: "1", ok: false, code: "auth/no-user", error: "Not signed in." });
  const b = setup(); await b.handler(ev({ type: T.SIGN_OUT, id: "2" })); assert.equal(b.signedOut(), 1); assert.deepEqual(b.sent[0], { v: V, type: T.RESULT, id: "2", ok: true });
  const c = setup({ getToken: async () => { throw Object.assign(new Error("secret internal detail"), { code: "auth/x" }); } });
  await c.handler(ev({ type: T.GET_TOKEN, id: "3" })); assert.equal(c.sent[0].ok, false); assert.equal(JSON.stringify(c.sent[0]).includes("secret"), false);
});

test("protocol version: missing = v1 accepted; a different version gets a clear error", async () => {
  const a = setup(); await a.handler(ev({ type: T.GET_TOKEN, id: "1" })); assert.equal(a.sent[0].ok, true);              // old kit, no `v`
  const b = setup(); await b.handler(ev({ v: V + 1, type: T.GET_TOKEN, id: "2" }));
  assert.equal(b.sent[0].code, "account/protocol-mismatch"); assert.match(b.sent[0].error, /update account-client/);
  const c = setup(); await c.handler(ev({ v: V + 1, type: T.SIGN_OUT, id: "3" })); assert.equal(c.signedOut(), 0);         // nothing executed
  assert.deepEqual(authMessage(null), { v: V, type: T.AUTH, user: null });
});

test("HELLO says nothing until the stored login is known (reporting null early causes redirect loops)", async () => {
  let known; const a = setup({ getUser: () => known });
  await a.handler(ev({ type: T.HELLO })); assert.deepEqual(a.sent, []);                 // not restored yet
  known = null; await a.handler(ev({ type: T.HELLO })); assert.deepEqual(a.sent, [{ v: V, type: T.AUTH, user: null }]);   // restored: signed out
  known = { uid: "u1" }; a.sent.length = 0; await a.handler(ev({ type: T.HELLO })); assert.equal(a.sent[0].user.uid, "u1");
});
