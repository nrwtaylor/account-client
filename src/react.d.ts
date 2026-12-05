import type { ReactNode } from "react";
import type { AccountUser, AccountClient } from "./index";
export type AccountStatus = "loading" | "signedIn" | "signedOut" | "error";
export interface AccountContextValue {
  status: AccountStatus; user: AccountUser | null;
  getToken: AccountClient["getToken"]; fetch: AccountClient["fetch"]; signIn: AccountClient["signIn"]; signOut: AccountClient["signOut"];
}
export function AccountProvider(props: { accountUrl?: string; children?: ReactNode }): JSX.Element;
export function useAccount(): AccountContextValue;
export function RequireAccount(props: { children?: ReactNode; fallback?: ReactNode; required?: boolean }): JSX.Element | null;

