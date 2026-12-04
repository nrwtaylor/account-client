// Used by Account's /bridge page (not by apps). `getUser()` must return undefined until the stored login has been restored,
// then the user object or null. Reporting null early makes apps think the user is signed out and redirect to sign-in.
// Free of Firebase and the DOM so it can be unit-tested.
// Only the embedding parent window, on this exact origin, is ever answered.
import { MESSAGE as T, PROTOCOL_VERSION } from "./protocol.js";
export { MESSAGE, PROTOCOL_VERSION } from "./protocol.js";

export const authMessage = (user) => ({ v: PROTOCOL_VERSION, type: T.AUTH, user });

export function createBridgeHandler({ origin, parent, post, getToken, signOut, getUser }) {
  const send = (m) => post({ v: PROTOCOL_VERSION, ...m });
  return async function onMessage(event) {
    if (!event || event.origin !== origin || event.source !== parent) return;
    const m = event.data;
    if (!m || typeof m !== "object" || typeof m.type !== "string") return;
    const id = typeof m.id === "string" && m.id.length <= 64 ? m.id : null;
    const reply = m.type === T.SIGN_OUT ? T.RESULT : T.TOKEN;
    // Older kits send no version (treated as 1). A different version gets a clear error instead of undefined behaviour.
    if (m.v !== undefined && m.v !== PROTOCOL_VERSION) {
      if (id) send({ type: reply, id, ok: false, code: "account/protocol-mismatch", error: `Account speaks protocol v${PROTOCOL_VERSION}; update account-client.` });
      return;
    }
    try {
      if (m.type === T.HELLO) {
        const u = getUser();                                   // undefined = stored login not restored yet: say nothing.
        return u === undefined ? undefined : send({ type: T.AUTH, user: u });   // the first real AUTH message follows by itself
      }
      if (m.type === T.GET_TOKEN && id) {
        const t = await getToken(m.forceRefresh === true);
        return send(t ? { type: T.TOKEN, id, ok: true, token: t.token, expiresAt: t.expiresAt }
                      : { type: T.TOKEN, id, ok: false, code: "auth/no-user", error: "Not signed in." });
      }
      if (m.type === T.SIGN_OUT && id) { await signOut(); return send({ type: T.RESULT, id, ok: true }); }
    } catch (e) {
      if (id) send({ type: reply, id, ok: false, code: e?.code, error: "Request failed." });
    }
  };
}
