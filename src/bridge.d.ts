export { PROTOCOL_VERSION, MESSAGE } from "./index";
export function authMessage(user: unknown): { v: number; type: string; user: unknown };
export interface BridgeHandlerOptions {
  origin: string; parent: unknown; post: (message: unknown) => void;
  getToken: (forceRefresh: boolean) => Promise<{ token: string; expiresAt: number } | null>;
  signOut: () => Promise<void>; getUser: () => unknown;
}
export function createBridgeHandler(opts: BridgeHandlerOptions): (event: { origin: string; source: unknown; data: unknown }) => Promise<void>;
