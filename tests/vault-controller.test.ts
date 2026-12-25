import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { VaultController } from "../src/background/vault-controller";
import { DEFAULT_BROWSER_INTEGRATION_OPTIONS as options } from "../src/shared/settings";
import { createEncryptedLogin } from "../src/vault/encrypt-login";
import type { SyncResponse } from "../src/api/models";

let encrypted: SyncResponse | null;
vi.mock("../src/shared/database", () => ({
  readEncryptedSync: async () => encrypted,
  writeEncryptedSync: async (payload: SyncResponse) => { encrypted = payload; },
  clearEncryptedSync: async () => { encrypted = null; },
}));
vi.mock("../src/shared/persistent-session", () => ({ clearPersistentAuthSession: async () => undefined }));
const key = new Uint8Array(64).fill(7);
const token = `h.${btoa(JSON.stringify({ sub: "user-1" }))}.s`;
let local: Record<string, unknown>;
let session: Record<string, unknown>;
let payload: SyncResponse;
let fetchMock: ReturnType<typeof vi.fn>;
const storage = (data: Record<string, unknown>) => ({
  get: async (name: string) => ({ [name]: data[name] }),
  set: async (values: Record<string, unknown>) => { Object.assign(data, structuredClone(values)); },
  remove: async (name: string) => { delete data[name]; },
});
beforeEach(() => {
  local = { accountMetadata: { email: "test@example.com", baseUrl: "https://vault.example.com", itemCount: 0 }, serverSnapshot: { baseUrl: "https://vault.example.com" } };
  session = { authSession: { email: "test@example.com", baseUrl: "https://vault.example.com", accessToken: token, userKey: [...key] } };
  encrypted = payload = { Ciphers: [] };
  vi.stubGlobal("chrome", { storage: { local: storage(local), session: storage(session) } });
  fetchMock = vi.fn(async () => new Response(JSON.stringify(payload), { headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it("keeps one prompt and deadline across repeated submits and MFA navigation", async () => {
  const controller = new VaultController();
  const first = await controller.inspectSiteLogin(1, "https://example.com/login", "alice", "secret", options, 0);
  const again = await controller.inspectSiteLogin(1, "https://example.com/mfa", "alice", "secret", options, 0);
  expect(again).toEqual(first);
  expect(first).toMatchObject({ expiresAt: expect.any(Number) });
  expect(await controller.pendingSitePrompt(1, "https://example.com/mfa", 0)).toEqual(first);
  expect(await controller.pendingSitePrompt(1, "https://evil.example/", 0)).toBeNull();
  expect(await controller.pendingSitePrompt(1, "https://example.com/mfa", 2)).toBeNull();
  expect(await controller.inspectSiteLogin(1, "https://example.com/login", "alice", "secret", options, 2)).toBeNull();
});

it("expires after ten seconds and suppresses the same login after a worker restart", async () => {
  vi.useFakeTimers();
  const controller = new VaultController();
  const first = await controller.inspectSiteLogin(1, "https://example.com", "alice", "secret", options, 0);
  expect(first?.expiresAt).toBe(Date.now() + 10_000);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(await controller.pendingSitePrompt(1, "https://example.com", 0)).toBeNull();
  const restarted = new VaultController();
  expect(await restarted.inspectSiteLogin(1, "https://example.com/mfa", "alice", "secret", options, 0)).toBeNull();
  expect(await restarted.inspectSiteLogin(1, "https://example.com", "alice", "changed", options, 0)).not.toBeNull();
});

it("persists a configured prompt, and dismisses it without re-prompting", async () => {
  const controller = new VaultController();
  const first = await controller.inspectSiteLogin(1, "https://example.com", "alice", "secret", { ...options, savePromptTimeoutSeconds: 60 }, 0);
  expect(first!.expiresAt - Date.now()).toBeGreaterThan(59_000);
  const restarted = new VaultController();
  expect(await restarted.pendingSitePrompt(1, "https://example.com/mfa", 0)).toEqual(first);
  await restarted.dismissPendingSiteLogin(1, first!.id);
  expect(await restarted.inspectSiteLogin(1, "https://example.com/mfa", "alice", "secret", options, 0)).toBeNull();
});

it("pulls a server password change into the cached vault", async () => {
  const controller = new VaultController();
  await controller.sync();
  payload = { Ciphers: [{ ...await createEncryptedLogin({ name: "Example", username: "alice", password: "new secret", uri: "https://example.com" }, key), Id: "login" }] };
  await controller.sync();
  expect(await controller.siteCredential("login", "https://example.com")).toEqual({ username: "alice", password: "new secret" });
});

it("does not repopulate decrypted credentials if locking interrupts sync", async () => {
  const controller = new VaultController();
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  let started!: () => void;
  const began = new Promise<void>((resolve) => { started = resolve; });
  fetchMock.mockImplementationOnce(async () => { started(); await waiting; return new Response(JSON.stringify({ Ciphers: [] }), { headers: { "content-type": "application/json" } }); });
  const syncing = controller.sync().catch(() => undefined);
  await began;
  await controller.lock();
  release();
  await syncing;
  await expect(controller.list({ type: "vault.list", query: "" })).rejects.toThrow("locked");
});

it("syncs ciphertext while locked without unlocking the vault", async () => {
  const controller = new VaultController();
  await controller.lock();
  payload = { Ciphers: [], Folders: [{ Id: "new folder" }] };
  await controller.sync();
  expect(encrypted).toEqual(payload);
  expect(await controller.getState()).toMatchObject({ phase: "locked", lastSync: expect.any(String) });
});

it("sends edits to the backend and performs a fresh sync after an older sync finishes", async () => {
  const login = { name: "Example", username: "alice", password: "old secret", uri: "https://example.com" };
  const raw = { ...await createEncryptedLogin(login, key), Id: "login" };
  payload = { Ciphers: [raw] };
  const controller = new VaultController();
  await controller.sync();
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  let started!: () => void;
  const began = new Promise<void>((resolve) => { started = resolve; });
  let written!: () => void;
  const saved = new Promise<void>((resolve) => { written = resolve; });
  const requests: string[] = [];
  let holdNextSync = true;
  fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
    requests.push(`${init.method} ${url}`);
    let body: unknown = payload;
    if (init.method === "PUT") {
      payload = { Ciphers: [{ ...JSON.parse(init.body as string), Id: "login" }] };
      body = payload;
      written();
    } else if (url.endsWith("/ciphers/login")) body = raw;
    else if (holdNextSync) { holdNextSync = false; started(); await waiting; }
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  });
  const background = controller.sync();
  await began;
  const editing = controller.updateLogin("login", { ...login, password: "new secret" });
  await saved;
  release();
  await Promise.all([background, editing]);
  expect(requests.at(-1)).toBe("GET https://vault.example.com/api/sync?excludeDomains=true");
  expect(await controller.siteCredential("login", "https://example.com")).toEqual({ username: "alice", password: "new secret" });
});

it("retains a pending login after a failed write so saving can be retried", async () => {
  const controller = new VaultController();
  const prompt = await controller.inspectSiteLogin(1, "https://example.com", "alice", "secret", options, 0);
  fetchMock.mockRejectedValueOnce(new Error("offline"));
  await expect(controller.savePendingSiteLogin(1, prompt!.id)).rejects.toThrow();
  expect(await controller.pendingSitePrompt(1, "https://example.com", 0)).toEqual(prompt);
});

it("refreshes an expired token once when a sync and edit run together", async () => {
  const login = { name: "Example", username: "alice", password: "secret", uri: "https://example.com" };
  const raw = { ...await createEncryptedLogin(login, key), Id: "login" };
  payload = { Ciphers: [raw] };
  const controller = new VaultController();
  await controller.sync();
  Object.assign(session.authSession as object, { refreshToken: "refresh", accessTokenExpiresAt: 0 });
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  let refreshes = 0;
  fetchMock.mockImplementation(async (url: string) => {
    let body: unknown = url.endsWith("/ciphers/login") ? raw : payload;
    if (url.endsWith("/connect/token")) {
      refreshes++;
      await waiting;
      body = { access_token: token, refresh_token: "new refresh", expires_in: 3600 };
    }
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  });
  const tasks = Promise.all([controller.sync(), controller.updateLogin("login", login)]);
  await vi.waitFor(() => expect(refreshes).toBeGreaterThan(0));
  release();
  await tasks;
  expect(refreshes).toBe(1);
});

it("does not restore decrypted credentials when a write finishes after locking", async () => {
  const controller = new VaultController();
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  let started!: () => void;
  const began = new Promise<void>((resolve) => { started = resolve; });
  fetchMock.mockImplementationOnce(async () => {
    started();
    await waiting;
    return new Response("{}", { headers: { "content-type": "application/json" } });
  });
  const saving = controller.createLogin({ name: "Example", username: "alice", password: "secret", uri: "https://example.com" });
  await began;
  await controller.lock();
  release();
  await saving;
  await expect(controller.list({ type: "vault.list", query: "" })).rejects.toThrow("locked");
});

it("consumes a committed save even if the following refresh fails", async () => {
  const controller = new VaultController();
  const prompt = await controller.inspectSiteLogin(1, "https://example.com", "alice", "secret", options, 0);
  fetchMock.mockResolvedValueOnce(new Response("{}", { headers: { "content-type": "application/json" } })).mockRejectedValueOnce(new Error("offline"));
  await expect(controller.savePendingSiteLogin(1, prompt!.id)).resolves.toBeUndefined();
  expect(await controller.pendingSitePrompt(1, "https://example.com", 0)).toBeNull();
  await expect(controller.savePendingSiteLogin(1, prompt!.id)).rejects.toThrow("expired");
});

it("blocks a sync that starts while lock is clearing pending prompt storage", async () => {
  const controller = new VaultController();
  let finishCleanup!: () => void;
  const cleanup = new Promise<void>((resolve) => { finishCleanup = resolve; });
  let cleanupStarted!: () => void;
  const clearing = new Promise<void>((resolve) => { cleanupStarted = resolve; });
  const originalSet = chrome.storage.session.set;
  vi.spyOn(chrome.storage.session, "set").mockImplementation(async (values) => {
    if ("pendingSiteLogins" in values) { cleanupStarted(); await cleanup; }
    await originalSet(values);
  });
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  let started!: () => void;
  const began = new Promise<void>((resolve) => { started = resolve; });
  fetchMock.mockImplementationOnce(async () => {
    started(); await waiting;
    return new Response('{"Ciphers":[]}', { headers: { "content-type": "application/json" } });
  });
  const locking = controller.lock();
  await clearing;
  const syncing = controller.sync().catch(() => undefined);
  await began;
  finishCleanup();
  await locking;
  release();
  await syncing;
  await expect(controller.list({ type: "vault.list", query: "" })).rejects.toThrow("locked");
});

it("siteTotp refuses other sites and protected items and returns a code for a match", async () => {
  const login = { name: "Example", username: "alice", password: "secret", uri: "https://example.com", totp: "JBSWY3DPEHPK3PXP" };
  payload = { Ciphers: [
    { ...await createEncryptedLogin(login, key), Id: "login" },
    { ...await createEncryptedLogin(login, key), Id: "locked", reprompt: 1 },
    { ...await createEncryptedLogin({ ...login, totp: "" }, key), Id: "plain" },
  ] };
  const controller = new VaultController();
  await controller.sync();
  expect(await controller.siteTotp("login", "https://example.com/login")).toMatchObject({ code: expect.stringMatching(/^\d{6}$/), period: 30 });
  await expect(controller.siteTotp("login", "https://evil.example")).rejects.toThrow("not mapped");
  await expect(controller.siteTotp("locked", "https://example.com")).rejects.toThrow("protected");
  await expect(controller.siteTotp("plain", "https://example.com")).rejects.toThrow("authenticator key");
});

it("a prompt update does not rewrite the stored uris", async () => {
  const raw: Record<string, unknown> = { ...await createEncryptedLogin({ name: "Example", username: "alice", password: "old", uri: "https://example.com" }, key), Id: "login" };
  payload = { Ciphers: [raw] };
  const controller = new VaultController();
  await controller.sync();
  const prompt = await controller.inspectSiteLogin(1, "https://example.com/login", "alice", "new", options, 0);
  expect(prompt).toMatchObject({ action: "update" });
  let put: { login: { uris: unknown[] } } | undefined;
  fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
    if (init.method === "PUT") put = JSON.parse(init.body as string);
    return new Response(JSON.stringify(url.endsWith("/ciphers/login") ? raw : payload), { headers: { "content-type": "application/json" } });
  });
  await controller.savePendingSiteLogin(1, prompt!.id, { name: "Example", username: "alice", password: "new", uri: "https://example.com/login" });
  expect(put!.login.uris).toEqual((raw.login as { uris: unknown[] }).uris);
});

it("delete refuses an unauthorized reprompt item and trashes a normal one", async () => {
  const login = { name: "Example", username: "alice", password: "secret", uri: "https://example.com" };
  payload = { Ciphers: [
    { ...await createEncryptedLogin(login, key), Id: "plain" },
    { ...await createEncryptedLogin(login, key), Id: "locked", reprompt: 1 },
  ] };
  const controller = new VaultController();
  await controller.sync();
  await expect(controller.deleteLogin("locked")).rejects.toThrow("protected login before deleting");
  const calls: string[] = [];
  fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
    calls.push(`${init.method} ${url}`);
    return init.method === "PUT" ? new Response(null, { status: 200 }) : new Response(JSON.stringify(payload), { headers: { "content-type": "application/json" } });
  });
  await controller.deleteLogin("plain");
  expect(calls[0]).toBe("PUT https://vault.example.com/api/ciphers/plain/delete");
});

it("updates the site's only login when a password form has no username", async () => {
  const login = { name: "Bank", username: "alice", password: "old", uri: "https://bank.example" };
  payload = { Ciphers: [{ ...await createEncryptedLogin(login, key), Id: "login" }] };
  const controller = new VaultController();
  await controller.sync();
  expect(await controller.inspectSiteLogin(1, "https://bank.example/login", "", "old", options)).toBeNull();
  expect(await controller.inspectSiteLogin(1, "https://bank.example/change", "", "new", options))
    .toMatchObject({ action: "update", name: "Bank", username: "alice", password: "new" });
  expect(await controller.inspectSiteLogin(2, "https://bank.example/login", "bob", "new", options))
    .toMatchObject({ action: "save", username: "bob" });
});

it("does not guess between several logins when the username is unknown", async () => {
  const login = { name: "Bank", username: "alice", password: "old", uri: "https://bank.example" };
  payload = { Ciphers: [
    { ...await createEncryptedLogin(login, key), Id: "a" },
    { ...await createEncryptedLogin({ ...login, username: "bob", password: "other" }, key), Id: "b" },
  ] };
  const controller = new VaultController();
  await controller.sync();
  expect(await controller.inspectSiteLogin(1, "https://bank.example/login", "", "other", options)).toBeNull();
  expect(await controller.inspectSiteLogin(1, "https://bank.example/change", "", "new", options))
    .toMatchObject({ action: "save", username: "" });
});

it("ranks a site's logins by how often they are filled, until logout", async () => {
  vi.useFakeTimers();
  const login = { name: "Broker", username: "alice", password: "a", uri: "https://broker.example", totp: "JBSWY3DPEHPK3PXP" };
  payload = { Ciphers: [
    { ...await createEncryptedLogin(login, key), Id: "a" },
    { ...await createEncryptedLogin({ ...login, username: "bob" }, key), Id: "b" },
  ] };
  const url = "https://broker.example/login";
  const controller = new VaultController();
  await controller.sync();
  const order = async () => (await controller.siteSuggestions(url)).map((item) => item.id);
  expect(await order()).toEqual(["a", "b"]);
  await controller.siteCredential("b", url);
  await controller.siteTotp("b", url); // The same sign-in, so it counts once.
  expect(await order()).toEqual(["b", "a"]);
  expect((await controller.list({ type: "vault.list", query: "", currentUrl: url })).map((item) => item.id)).toEqual(["b", "a"]);
  expect((await controller.list({ type: "vault.list", query: "" })).map((item) => item.id)).toEqual(["a", "b"]);
  await vi.advanceTimersByTimeAsync(600_000);
  await controller.siteTotp("a", url);
  expect(await order()).toEqual(["a", "b"]); // Equal counts: the most recent wins.
  await vi.advanceTimersByTimeAsync(600_000);
  await controller.siteCredential("b", url);
  await vi.advanceTimersByTimeAsync(600_000);
  await controller.siteCredential("b", url);
  await vi.advanceTimersByTimeAsync(600_000);
  await controller.siteCredential("a", url);
  expect(await order()).toEqual(["b", "a"]);
  await controller.logout();
  expect(local.loginUsage).toBeUndefined();
});
