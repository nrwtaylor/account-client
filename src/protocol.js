// The single definition of the Account <-> app message protocol. Bump PROTOCOL_VERSION only for BREAKING changes
// (and keep the bridge accepting the previous version for a while): apps and Account are deployed separately.
export const PROTOCOL_VERSION = 1;
export const MESSAGE = {
  HELLO: "account:hello", GET_TOKEN: "account:getToken", SIGN_OUT: "account:signOut",   // app -> bridge
  AUTH: "account:auth", TOKEN: "account:token", RESULT: "account:result",                // bridge -> app
};
