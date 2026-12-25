import { normalizeServerEnvironment } from "../shared/environment";
import { generatePassword } from "../crypto/password-generator";
import type {
  ExtensionRequest,
  ExtensionResponse,
  PublicAppState,
  ResponseData,
} from "../shared/messages";
import {
  DEFAULT_BROWSER_INTEGRATION_OPTIONS,
  DEFAULT_GENERATOR_OPTIONS,
  isVaultTimeoutMinutes,
  normalizeGeneratorOptions,
  type BrowserIntegrationOptions,
  type StoredGeneratorOptions,
  type VaultTimeoutMinutes,
} from "../shared/settings";
import type { VaultItemDetail, VaultItemSummary } from "../vault/models";

const views = {
  setup: element<HTMLElement>("setup-view"),
  login: element<HTMLElement>("login-view"),
  locked: element<HTMLElement>("locked-view"),
  vault: element<HTMLElement>("vault-view"),
  generator: element<HTMLElement>("generator-view"),
  settings: element<HTMLElement>("settings-view"),
  detail: element<HTMLElement>("detail-view"),
  editor: element<HTMLElement>("editor-view"),
};
const appTitle = element<HTMLHeadingElement>("app-title");
const headerBack = element<HTMLButtonElement>("header-back");
const brandMark = element<HTMLSpanElement>("brand-mark");
const statePill = element<HTMLSpanElement>("state-pill");
const subtitle = element<HTMLParagraphElement>("subtitle");
const addLogin = element<HTMLButtonElement>("add-login");
const accountAvatar = element<HTMLButtonElement>("account-avatar");
const bottomNav = element<HTMLElement>("bottom-nav");
const navVault = element<HTMLButtonElement>("nav-vault");
const navGenerator = element<HTMLButtonElement>("nav-generator");
const status = element<HTMLParagraphElement>("status");
const serverForm = element<HTMLFormElement>("server-form");
const serverUrl = element<HTMLInputElement>("server-url");
const serverSubmit = element<HTMLButtonElement>("server-submit");
const serverDetail = element<HTMLParagraphElement>("server-detail");
const changeServer = element<HTMLButtonElement>("change-server");
const loginForm = element<HTMLFormElement>("login-form");
const email = element<HTMLInputElement>("email");
const masterPassword = element<HTMLInputElement>("master-password");
const loginSubmit = element<HTMLButtonElement>("login-submit");
const twoFactorFields = element<HTMLFieldSetElement>("two-factor-fields");
const twoFactorProvider = element<HTMLSelectElement>("two-factor-provider");
const sendEmailCode = element<HTMLButtonElement>("send-email-code");
const twoFactorToken = element<HTMLInputElement>("two-factor-token");
const twoFactorRemember = element<HTMLInputElement>("two-factor-remember");
const deviceFields = element<HTMLFieldSetElement>("device-fields");
const deviceOtp = element<HTMLInputElement>("device-otp");
const unlockForm = element<HTMLFormElement>("unlock-form");
const unlockPassword = element<HTMLInputElement>("unlock-password");
const unlockSubmit = element<HTMLButtonElement>("unlock-submit");
const lockedAccount = element<HTMLParagraphElement>("locked-account");
const search = element<HTMLInputElement>("search");
const itemList = element<HTMLDivElement>("item-list");
const emptyState = element<HTMLParagraphElement>("empty-state");
const vaultContext = element<HTMLParagraphElement>("vault-context");
const detailIcon = element<HTMLSpanElement>("detail-icon");
const detailName = element<HTMLHeadingElement>("detail-name");
const detailUri = element<HTMLParagraphElement>("detail-uri");
const detailUsername = element<HTMLSpanElement>("detail-username");
const detailPassword = element<HTMLSpanElement>("detail-password");
const detailTotp = element<HTMLSpanElement>("detail-totp");
const detailTotpTimer = element<HTMLSpanElement>("detail-totp-timer");
const totpRow = element<HTMLDivElement>("totp-row");
const passwordRow = element<HTMLDivElement>("password-row");
const fillDetail = element<HTMLButtonElement>("fill-detail");
const repromptForm = element<HTMLFormElement>("reprompt-form");
const repromptPassword = element<HTMLInputElement>("reprompt-password");
const repromptSubmit = element<HTMLButtonElement>("reprompt-submit");
const editorForm = element<HTMLFormElement>("editor-form");
const editorTitle = element<HTMLHeadingElement>("editor-title");
const loginName = element<HTMLInputElement>("login-name");
const loginUsername = element<HTMLInputElement>("login-username");
const loginPassword = element<HTMLInputElement>("login-password");
const loginUri = element<HTMLInputElement>("login-uri");
const loginTotp = element<HTMLInputElement>("login-totp");
const loginNotes = element<HTMLTextAreaElement>("login-notes");
const loginFavorite = element<HTMLInputElement>("login-favorite");
const editorSubmit = element<HTMLButtonElement>("editor-submit");
const editLogin = element<HTMLButtonElement>("edit-login");
const deleteLogin = element<HTMLButtonElement>("delete-login");
const siteAccess = element<HTMLButtonElement>("site-access");
const vaultTimeout = element<HTMLSelectElement>("vault-timeout");
const settingsAccount = element<HTMLParagraphElement>("settings-account");
const settingsServer = element<HTMLParagraphElement>("settings-server");
const appVersion = element<HTMLParagraphElement>("app-version");
const generatorOutput = element<HTMLInputElement>("generator-output");
const generatorStrengthBar = element<HTMLDivElement>("generator-strength-bar");
const generatorStrengthLabel = element<HTMLSpanElement>("generator-strength-label");
const generatorLength = element<HTMLInputElement>("generator-length");
const generatorLengthValue = element<HTMLOutputElement>("generator-length-value");
const generatorUppercase = element<HTMLInputElement>("generator-uppercase");
const generatorLowercase = element<HTMLInputElement>("generator-lowercase");
const generatorNumbers = element<HTMLInputElement>("generator-numbers");
const generatorSymbols = element<HTMLInputElement>("generator-symbols");
const generatorSymbolSet = element<HTMLInputElement>("generator-symbol-set");
const askAddLogin = element<HTMLInputElement>("ask-add-login");
const savePromptTimeout = element<HTMLInputElement>("save-prompt-timeout");
const askUpdateLogin = element<HTMLInputElement>("ask-update-login");
const excludedDomainForm = element<HTMLFormElement>("excluded-domain-form");
const excludedDomain = element<HTMLInputElement>("excluded-domain");
const excludedDomainList = element<HTMLDivElement>("excluded-domain-list");

let currentUrl: string | undefined;
let selectedItem: VaultItemDetail | null = null;
let editingId: string | null = null;
let siteIntegrationEnabled = false;
let vaultTimeoutMinutes: VaultTimeoutMinutes = 0;
let browserOptions: BrowserIntegrationOptions = { ...DEFAULT_BROWSER_INTEGRATION_OPTIONS };
let generatorOptions: StoredGeneratorOptions = { ...DEFAULT_GENERATOR_OPTIONS };
let totalItems = 0;
let currentView: keyof typeof views = "setup";
let statusTimer: number | undefined;
let totpInterval: number | undefined;
let totpRemaining = 0;
let totpItemId: string | null = null;

void initialize().catch(showError);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes.accountMetadata) return;
  if (currentView === "vault") void refreshState();
});

serverForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void verifyServer();
});
loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void login();
});
unlockForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void unlock();
});
repromptForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void authorizeReprompt();
});
editorForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void saveEditor();
});
changeServer.addEventListener("click", () => showView("setup"));
element("locked-logout").addEventListener("click", () => void logout());
element("logout").addEventListener("click", () => void logout());
element("lock").addEventListener("click", () => void lock());
element("sync").addEventListener("click", () => void syncVault());
addLogin.addEventListener("click", () => openEditor());
accountAvatar.addEventListener("click", () => showView("settings"));
navVault.addEventListener("click", () => {
  showView("vault");
  void loadItems();
});
navGenerator.addEventListener("click", () => {
  showView("generator");
  refreshGeneratedPassword();
});
siteAccess.addEventListener("click", () => void toggleSiteIntegration());
vaultTimeout.addEventListener("change", () => void updateVaultTimeout());
editLogin.addEventListener("click", () => selectedItem && openEditor(selectedItem));
confirmClick(deleteLogin, () => selectedItem && void deleteItem(selectedItem.id));
itemList.addEventListener("scroll", () => {
  for (const menu of itemList.querySelectorAll<HTMLElement>(".item-menu:popover-open")) menu.hidePopover();
});
headerBack.addEventListener("click", () => {
  if (currentView === "editor" && editingId) {
    const id = editingId;
    editingId = null;
    void showDetail(id);
    return;
  }
  editingId = null;
  selectedItem = null;
  showView("vault");
});
element("generate-password").addEventListener("click", () => {
  loginPassword.value = defaultGeneratedPassword();
  loginPassword.focus();
  loginPassword.select();
});
element("generator-refresh").addEventListener("click", refreshGeneratedPassword);
element("generator-regenerate-inline").addEventListener("click", refreshGeneratedPassword);
element("generator-copy").addEventListener("click", () => {
  void copySecret(generatorOutput.value, "Generated password copied.", element<HTMLButtonElement>("generator-copy"));
});
element("generator-use").addEventListener("click", () => {
  const password = generatorOutput.value;
  openEditor();
  loginPassword.value = password;
});
for (const input of [
  generatorLength,
  generatorUppercase,
  generatorLowercase,
  generatorNumbers,
  generatorSymbols,
  generatorSymbolSet,
]) {
  input.addEventListener("input", refreshGeneratedPassword);
  input.addEventListener("change", () => void persistGeneratorOptions());
}
askAddLogin.addEventListener("change", () => void updateBrowserOptions());
askUpdateLogin.addEventListener("change", () => void updateBrowserOptions());
savePromptTimeout.addEventListener("change", () => {
  if (savePromptTimeout.reportValidity()) void updateBrowserOptions();
});
excludedDomainForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void addExcludedDomain();
});
fillDetail.addEventListener("click", () => selectedItem && void fill(selectedItem.id));
detailUri.addEventListener("click", () => {
  if (selectedItem?.uri) void openWebsite(selectedItem.uri);
});
element("copy-username").addEventListener("click", () =>
  selectedItem && void copySecret(selectedItem.username, "Username copied.", element<HTMLButtonElement>("copy-username")),
);
element("copy-password").addEventListener("click", () =>
  selectedItem && void copySecret(selectedItem.password, "Password copied.", element<HTMLButtonElement>("copy-password")),
);
element("copy-totp").addEventListener("click", () => void copyTotp());
twoFactorProvider.addEventListener("change", updateTwoFactorControls);
sendEmailCode.addEventListener("click", () => void requestEmailCode());
element("reveal-password").addEventListener("click", () => {
  const hidden = detailPassword.classList.toggle("password-mask");
  const button = element<HTMLButtonElement>("reveal-password");
  button.replaceChildren(iconSvg(hidden ? "eye" : "eye-off"));
  button.title = hidden ? "Show password" : "Hide password";
  button.setAttribute("aria-label", hidden ? "Show password" : "Hide password");
});
search.addEventListener("input", () => void loadItems());

async function initialize(): Promise<void> {
  appVersion.textContent = `LeanVault ${chrome.runtime.getManifest().version}`;
  currentUrl = await activeTabUrl();
  await refreshSettings();
  refreshGeneratedPassword();
  await refreshState();
}

async function refreshSettings(): Promise<void> {
  const data = await request({ type: "settings.get" });
  if (data.type !== "settings") return;
  siteIntegrationEnabled = data.siteIntegrationEnabled;
  vaultTimeoutMinutes = data.vaultTimeoutMinutes;
  browserOptions = data.browserOptions;
  generatorOptions = normalizeGeneratorOptions(data.generatorOptions);
  vaultTimeout.value = String(vaultTimeoutMinutes);
  askAddLogin.checked = browserOptions.askAddLogin;
  askUpdateLogin.checked = browserOptions.askUpdateLogin;
  savePromptTimeout.value = String(browserOptions.savePromptTimeoutSeconds);
  generatorLength.value = String(generatorOptions.length);
  generatorUppercase.checked = generatorOptions.uppercase;
  generatorLowercase.checked = generatorOptions.lowercase;
  generatorNumbers.checked = generatorOptions.numbers;
  generatorSymbols.checked = generatorOptions.symbols;
  generatorSymbolSet.value = generatorOptions.symbolSet;
  generatorSymbolSet.disabled = !generatorOptions.symbols;
  renderExcludedDomains();
  updateSiteAccessButton();
}

async function toggleSiteIntegration(): Promise<void> {
  try {
    const enabled = !siteIntegrationEnabled;
    if (enabled) {
      const granted = await chrome.permissions.request({ origins: ["https://*/*", "http://*/*"] });
      if (!granted) throw new Error("Website access was not granted.");
    }
    const data = await request({ type: "settings.siteIntegration", enabled });
    if (data.type !== "settings") throw new Error("The background worker returned invalid settings.");
    siteIntegrationEnabled = data.siteIntegrationEnabled;
    vaultTimeoutMinutes = data.vaultTimeoutMinutes;
    browserOptions = data.browserOptions;
    generatorOptions = normalizeGeneratorOptions(data.generatorOptions);
    updateSiteAccessButton();
    showStatus(siteIntegrationEnabled ? "Website autofill and save prompts enabled." : "Website prompts disabled.", "success");
  } catch (error) {
    showError(error);
  }
}

async function updateBrowserOptions(next?: BrowserIntegrationOptions): Promise<void> {
  const previous = browserOptions;
  const options = next ?? {
    ...browserOptions,
    askAddLogin: askAddLogin.checked,
    askUpdateLogin: askUpdateLogin.checked,
    savePromptTimeoutSeconds: Number(savePromptTimeout.value),
  };
  try {
    const data = await request({ type: "settings.browserOptions", options });
    if (data.type !== "settings") throw new Error("The background worker returned invalid settings.");
    browserOptions = data.browserOptions;
    askAddLogin.checked = browserOptions.askAddLogin;
    askUpdateLogin.checked = browserOptions.askUpdateLogin;
    savePromptTimeout.value = String(browserOptions.savePromptTimeoutSeconds);
    renderExcludedDomains();
    showStatus("Save-to-vault preferences updated.", "success");
  } catch (error) {
    browserOptions = previous;
    askAddLogin.checked = previous.askAddLogin;
    askUpdateLogin.checked = previous.askUpdateLogin;
    savePromptTimeout.value = String(previous.savePromptTimeoutSeconds);
    showError(error);
  }
}

async function addExcludedDomain(): Promise<void> {
  const value = normalizeExcludedDomain(excludedDomain.value);
  if (!value) {
    showError(new Error("Enter a valid domain such as example.com."));
    return;
  }
  const options = { ...browserOptions, excludedDomains: [...new Set([...browserOptions.excludedDomains, value])] };
  excludedDomain.value = "";
  await updateBrowserOptions(options);
}

function renderExcludedDomains(): void {
  excludedDomainList.replaceChildren();
  for (const domain of browserOptions.excludedDomains) {
    const row = document.createElement("div");
    row.className = "excluded-domain-row";
    const label = document.createElement("span");
    label.className = "truncate";
    label.textContent = domain;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "small-button";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => {
      void updateBrowserOptions({
        ...browserOptions,
        excludedDomains: browserOptions.excludedDomains.filter((item) => item !== domain),
      });
    });
    row.append(label, remove);
    excludedDomainList.append(row);
  }
}

function normalizeExcludedDomain(value: string): string {
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    return url.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function updateSiteAccessButton(): void {
  siteAccess.textContent = siteIntegrationEnabled ? "Enabled" : "Enable";
  siteAccess.classList.toggle("is-enabled", siteIntegrationEnabled);
  siteAccess.title = siteIntegrationEnabled ? "Disable website integration" : "Enable website integration";
}

async function updateVaultTimeout(): Promise<void> {
  try {
    const minutes = Number(vaultTimeout.value);
    if (!isVaultTimeoutMinutes(minutes)) throw new Error("Unsupported vault timeout.");
    const data = await request({ type: "settings.vaultTimeout", minutes });
    if (data.type !== "settings") throw new Error("The background worker returned invalid settings.");
    vaultTimeoutMinutes = data.vaultTimeoutMinutes;
    vaultTimeout.value = String(vaultTimeoutMinutes);
    showStatus(timeoutConfirmation(vaultTimeoutMinutes), "success");
  } catch (error) {
    vaultTimeout.value = String(vaultTimeoutMinutes);
    showError(error);
  }
}

function timeoutConfirmation(minutes: VaultTimeoutMinutes): string {
  if (minutes === -1) return "Vault will stay unlocked on this browser until you lock or log out.";
  if (minutes === 0) return "Vault will remain unlocked until the browser closes.";
  return `Vault will lock after ${minutes < 60 ? `${minutes} minutes` : `${minutes / 60} hour${minutes === 60 ? "" : "s"}`} of inactivity.`;
}

async function refreshState(): Promise<void> {
  const data = await request({ type: "app.getState" });
  if (data.type !== "state") {
    throw new Error("The background worker returned an invalid state response.");
  }
  renderState(data.state);
}

function renderState(state: PublicAppState): void {
  clearStatus();
  switch (state.phase) {
    case "setup":
      markState("Not connected", "neutral");
      subtitle.textContent = "Connect a Vaultwarden server";
      showView("setup");
      break;
    case "signed-out":
      serverUrl.value = state.snapshot.baseUrl;
      email.value = state.email ?? "";
      serverDetail.textContent = serverLabel(state.snapshot.baseUrl, state.snapshot.serverVersion);
      markState("Signed out", "neutral");
      subtitle.textContent = state.snapshot.baseUrl;
      showView("login");
      break;
    case "locked":
      totalItems = state.itemCount;
      serverUrl.value = state.snapshot.baseUrl;
      lockedAccount.textContent = `${state.email} · ${state.itemCount} logins`;
      markState("Locked", "neutral");
      subtitle.textContent = state.email;
      showView("locked");
      unlockPassword.focus();
      break;
    case "unlocked":
      totalItems = state.itemCount;
      serverUrl.value = state.snapshot.baseUrl;
      markState("Unlocked", "success");
      subtitle.textContent = state.email;
      accountAvatar.textContent = accountInitials(state.email);
      accountAvatar.title = `Settings for ${state.email}`;
      settingsAccount.textContent = state.email;
      settingsServer.textContent = state.snapshot.baseUrl;
      vaultContext.textContent = currentUrl
        ? `${state.itemCount} logins · suggestions for this page first`
        : `${state.itemCount} logins`;
      if (state.decryptionFailures > 0) {
        showStatus(`${state.decryptionFailures} unsupported or damaged item(s) were skipped.`, "error");
      }
      showView("vault");
      void loadItems();
      break;
  }
}

async function verifyServer(): Promise<void> {
  setBusy(serverSubmit, true, "Verifying…");
  clearStatus();
  try {
    const environment = normalizeServerEnvironment(serverUrl.value);
    const granted = await chrome.permissions.request({ origins: [environment.originPattern] });
    if (!granted) {
      throw new Error("Server permission was not granted.");
    }
    const data = await request({ type: "server.check", baseUrl: environment.baseUrl });
    if (data.type !== "server") {
      throw new Error("The background worker returned an invalid server response.");
    }
    serverDetail.textContent = serverLabel(data.snapshot.baseUrl, data.snapshot.serverVersion);
    subtitle.textContent = data.snapshot.baseUrl;
    markState("Signed out", "neutral");
    showView("login");
    email.focus();
  } catch (error) {
    showError(error);
  } finally {
    setBusy(serverSubmit, false, "Verify server");
  }
}

async function login(): Promise<void> {
  setBusy(loginSubmit, true, "Signing in…");
  clearStatus();
  try {
    const data = await request({
      type: "auth.login",
      baseUrl: normalizeServerEnvironment(serverUrl.value).baseUrl,
      email: email.value,
      masterPassword: masterPassword.value,
      ...(twoFactorFields.hidden ? {} : { twoFactorProvider: Number(twoFactorProvider.value) }),
      ...(twoFactorToken.value ? { twoFactorToken: twoFactorToken.value } : {}),
      ...(twoFactorFields.hidden ? {} : { twoFactorRemember: twoFactorRemember.checked }),
      ...(deviceOtp.value ? { newDeviceOtp: deviceOtp.value } : {}),
    });
    if (data.type !== "login") {
      throw new Error("The background worker returned an invalid login response.");
    }
    if (data.result.status === "two-factor") {
      populateTwoFactor(data.result.providers);
      twoFactorFields.hidden = false;
      twoFactorToken.required = true;
      showStatus("Enter your two-step login code.", "neutral");
      twoFactorToken.focus();
      return;
    }
    if (data.result.status === "device-verification") {
      deviceFields.hidden = false;
      deviceOtp.required = true;
      showStatus(data.result.message, "neutral");
      deviceOtp.focus();
      return;
    }
    masterPassword.value = "";
    twoFactorToken.value = "";
    deviceOtp.value = "";
    await refreshState();
    showStatus(`Vault unlocked with ${data.result.itemCount} logins.`, "success");
  } catch (error) {
    showError(error);
  } finally {
    setBusy(loginSubmit, false, "Sign in and sync");
  }
}

async function unlock(): Promise<void> {
  setBusy(unlockSubmit, true, "Unlocking…");
  try {
    const data = await request({ type: "auth.unlock", masterPassword: unlockPassword.value });
    if (data.type !== "unlock") {
      throw new Error("The background worker returned an invalid unlock response.");
    }
    unlockPassword.value = "";
    await refreshState();
    showStatus(`Vault unlocked with ${data.itemCount} logins.`, "success");
  } catch (error) {
    showError(error);
  } finally {
    setBusy(unlockSubmit, false, "Unlock");
  }
}

async function loadItems(): Promise<void> {
  try {
    const data = await request({
      type: "vault.list",
      query: search.value,
      ...(currentUrl ? { currentUrl } : {}),
    });
    if (data.type !== "items") {
      throw new Error("The background worker returned an invalid vault list.");
    }
    renderItems(data.items);
  } catch (error) {
    showError(error);
  }
}

function renderItems(items: VaultItemSummary[]): void {
  itemList.replaceChildren();
  emptyState.hidden = items.length > 0;
  const matches = items.filter((item) => item.matched);
  const remaining = items.filter((item) => !item.matched);
  if (matches.length > 0) appendItemSection("Autofill suggestions", matches, matches.length);
  if (remaining.length > 0) {
    appendItemSection(search.value ? "Other results" : "All items", remaining, search.value ? remaining.length : totalItems);
  }
}

function appendItemSection(title: string, items: VaultItemSummary[], count: number): void {
  const section = document.createElement("section");
  section.className = "item-section";
  const heading = document.createElement("div");
  heading.className = "item-section-heading";
  const label = document.createElement("h2");
  label.textContent = title;
  const itemCount = document.createElement("span");
  itemCount.className = "item-count";
  itemCount.textContent = String(count);
  heading.append(label, itemCount);
  const group = document.createElement("div");
  group.className = "item-group";
  section.append(heading, group);
  let rendered = 0;
  const appendBatch = () => {
    const next = items.slice(rendered, rendered + 100);
    group.append(...next.map(createItemRow));
    rendered += next.length;
  };
  appendBatch();
  if (rendered < items.length) {
    const sentinel = document.createElement("span");
    sentinel.className = "item-sentinel";
    sentinel.setAttribute("aria-hidden", "true");
    section.append(sentinel);
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      appendBatch();
      if (rendered >= items.length) {
        observer.disconnect();
        sentinel.remove();
      }
    });
    observer.observe(sentinel);
  }
  itemList.append(section);
}

function createItemRow(item: VaultItemSummary): HTMLElement {
  const row = document.createElement("article");
  row.className = "item";
  row.setAttribute("role", "listitem");

  const icon = document.createElement("span");
  icon.className = "item-icon";
  icon.textContent = item.name.trim().charAt(0).toLocaleUpperCase() || "•";
  const favicon = siteFavicon(item.uri);
  if (favicon) {
    icon.append(favicon);
    // Logos can be transparent, so drop the fallback letter once one loads.
    favicon.addEventListener("load", () => icon.replaceChildren(favicon));
  }

  const main = document.createElement("div");
  main.className = "item-main";
  main.tabIndex = 0;
  const name = document.createElement("div");
  name.className = "item-name";
  if (item.favorite) {
    const star = iconSvg("star", "icon icon-star");
    star.setAttribute("aria-label", "Favorite");
    name.append(star);
  }
  const nameText = document.createElement("span");
  nameText.className = "item-name-text truncate";
  nameText.textContent = item.name;
  name.append(nameText);
  if (item.matched) {
    const dot = document.createElement("span");
    dot.className = "match-dot";
    dot.title = "Matches this page";
    dot.setAttribute("aria-label", "Matches this page");
    name.append(dot);
  }
  const meta = document.createElement("div");
  meta.className = "item-meta truncate";
  meta.textContent = item.username || item.uri || "Login";
  main.append(name, meta);
  const open = () => void showDetail(item.id);
  main.addEventListener("click", open);
  main.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open();
    }
  });

  const actions = document.createElement("div");
  actions.className = "row-actions";
  if (item.matched) {
    const fillButton = document.createElement("button");
    fillButton.className = "fill-button";
    fillButton.type = "button";
    fillButton.textContent = item.requiresReprompt ? "Open" : "Fill";
    fillButton.addEventListener("click", () =>
      item.requiresReprompt ? void showDetail(item.id) : void fill(item.id),
    );
    actions.append(fillButton);
  }
  if (item.uri) actions.append(rowIconButton("external-link", "Open website", () => void openWebsite(item.uri!)));
  const copyButton = rowIconButton("copy", "Copy");
  const copyMenu = floatingMenu(copyButton);
  const choose = (action: () => void) => () => {
    copyMenu.hidePopover();
    action();
  };
  if (item.username) copyMenu.append(itemAction("Copy username", "user", choose(() => void copySecret(item.username, "Username copied.", copyButton))));
  copyMenu.append(itemAction("Copy password", "key", choose(() => void copyItemPassword(item.id, copyButton))));
  if (item.hasTotp) copyMenu.append(itemAction("Copy code", "clock", choose(() => void copyItemTotp(item, copyButton))));
  actions.append(copyButton);

  const moreButton = rowIconButton("more", "More actions");
  const menu = floatingMenu(moreButton);
  const chooseMore = (action: () => void) => () => {
    menu.hidePopover();
    action();
  };
  menu.append(
    itemAction("Copy username", "user", chooseMore(() => void copySecret(item.username, "Username copied.", copyButton))),
    itemAction("Copy password", "key", chooseMore(() => void copyItemPassword(item.id, copyButton))),
  );
  if (item.editable) {
    const divider = document.createElement("div");
    divider.className = "menu-divider";
    menu.append(divider, itemAction("Edit", "pencil", chooseMore(() => void editItem(item.id))));
    const del = itemAction("Delete", "trash", () => {});
    del.classList.add("menu-danger");
    confirmClick(del, () => {
      menu.hidePopover();
      void deleteItem(item.id);
    });
    menu.append(del);
  }
  actions.append(moreButton);
  row.append(icon, main, actions, copyMenu, menu);
  return row;
}

async function openWebsite(uri: string): Promise<void> {
  try {
    const url = new URL(uri);
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("This login does not have a web address.");
    await chrome.tabs.create({ url: url.href });
    window.close();
  } catch (error) {
    showError(error);
  }
}

function siteFavicon(uri?: string): HTMLImageElement | null {
  if (!uri) return null;
  try {
    const pageUrl = new URL(uri);
    if (pageUrl.protocol !== "http:" && pageUrl.protocol !== "https:") return null;
    const faviconUrl = new URL(chrome.runtime.getURL("/_favicon/"));
    faviconUrl.searchParams.set("pageUrl", pageUrl.href);
    faviconUrl.searchParams.set("size", "32");
    const image = document.createElement("img");
    image.src = faviconUrl.href;
    image.alt = "";
    image.loading = "lazy";
    image.addEventListener("error", () => image.remove());
    return image;
  } catch {
    return null;
  }
}

function floatingMenu(trigger: HTMLButtonElement): HTMLDivElement {
  const menu = document.createElement("div");
  menu.className = "item-menu";
  menu.popover = "auto";
  trigger.popoverTargetElement = menu;
  menu.addEventListener("toggle", (event) => {
    if ((event as ToggleEvent).newState !== "open") return;
    const anchor = trigger.getBoundingClientRect();
    const box = menu.getBoundingClientRect();
    const edge = 8;
    const left = Math.max(edge, Math.min(anchor.right - box.width, window.innerWidth - box.width - edge));
    const below = anchor.bottom + 4;
    const top = below + box.height > window.innerHeight - edge ? Math.max(edge, anchor.top - box.height - 4) : below;
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  });
  return menu;
}

// Arms on first click, runs the action on a second click within 4 seconds.
function confirmClick(button: HTMLButtonElement, action: () => void): void {
  const labelEl = button.querySelector("span") ?? button;
  const label = labelEl.textContent;
  let timer: number | undefined;
  const reset = () => {
    clearTimeout(timer);
    timer = undefined;
    labelEl.textContent = label;
  };
  button.addEventListener("click", () => {
    if (timer === undefined) {
      labelEl.textContent = "Click again to delete";
      timer = window.setTimeout(reset, 4000);
      return;
    }
    reset();
    action();
  });
}

async function deleteItem(id: string): Promise<void> {
  try {
    const item = await getItemDetail(id);
    if (item.protected) {
      renderDetail(item);
      showStatus("Confirm your master password before deleting this login.", "neutral");
      return;
    }
    const data = await request({ type: "vault.delete", id });
    if (data.type !== "done") throw new Error("The background worker returned an invalid delete response.");
    selectedItem = null;
    showView("vault");
    await loadItems();
    showStatus("Login moved to trash.", "success");
  } catch (error) {
    showError(error);
  }
}

async function showDetail(id: string): Promise<void> {
  try {
    renderDetail(await getItemDetail(id));
  } catch (error) {
    showError(error);
  }
}

async function getItemDetail(id: string): Promise<VaultItemDetail> {
  const data = await request({ type: "vault.get", id, ...(currentUrl ? { currentUrl } : {}) });
  if (data.type !== "item") {
    throw new Error("The background worker returned an invalid vault item.");
  }
  return data.item;
}

function renderDetail(item: VaultItemDetail): void {
  selectedItem = item;
  detailIcon.textContent = item.name.trim().charAt(0).toLocaleUpperCase() || "•";
  const favicon = siteFavicon(item.uri);
  if (favicon) {
    detailIcon.append(favicon);
    favicon.addEventListener("load", () => detailIcon.replaceChildren(favicon));
  }
  detailName.textContent = item.name;
  detailUri.textContent = item.uri ?? "No website saved";
  detailUri.classList.toggle("detail-uri-link", Boolean(item.uri));
  detailUri.title = item.uri ? `Open ${item.uri}` : "";
  detailUsername.textContent = item.username || "—";
  detailPassword.textContent = item.password || "—";
  detailPassword.classList.add("password-mask");
  repromptForm.hidden = !item.protected;
  passwordRow.hidden = item.protected;
  fillDetail.hidden = item.protected;
  totpRow.hidden = !item.hasTotp;
  editLogin.hidden = !item.editable || item.protected;
  deleteLogin.hidden = editLogin.hidden;
  detailTotp.textContent = item.hasTotp ? "Loading…" : "";
  detailTotpTimer.hidden = true;
  const revealBtn = element<HTMLButtonElement>("reveal-password");
  revealBtn.replaceChildren(iconSvg("eye"));
  revealBtn.title = "Show password";
  revealBtn.setAttribute("aria-label", "Show password");
  showView("detail");
  if (item.protected) {
    repromptPassword.focus();
  }
  if (item.hasTotp) {
    startTotpRefresh(item.id);
  }
}

type IconName =
  | "external-link"
  | "copy"
  | "check"
  | "more"
  | "user"
  | "key"
  | "clock"
  | "pencil"
  | "trash"
  | "star"
  | "eye"
  | "eye-off";

const ICON_PATHS: Record<IconName, string[]> = {
  "external-link": [
    "M15 3h6v6",
    "M10 14 21 3",
    "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
  ],
  copy: [
    "M9 9h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2z",
    "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
  ],
  check: ["M20 6 9 17l-5-5"],
  more: [
    "M12 5a1 1 0 1 0 0.01 0",
    "M12 12a1 1 0 1 0 0.01 0",
    "M12 19a1 1 0 1 0 0.01 0",
  ],
  user: [
    "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2",
    "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  ],
  key: [
    "m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4",
    "m21 2-9.6 9.6",
    "M7.5 19a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9z",
  ],
  clock: [
    "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z",
    "M12 6v6l4 2",
  ],
  pencil: [
    "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",
    "m15 5 4 4",
  ],
  trash: [
    "M3 6h18",
    "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6",
    "M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2",
    "M10 11v6",
    "M14 11v6",
  ],
  star: [
    "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z",
  ],
  eye: [
    "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0",
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  ],
  "eye-off": [
    "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49",
    "M14.084 14.158a3 3 0 0 1-4.242-4.242",
    "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",
    "m2 2 20 20",
  ],
};

function iconSvg(name: IconName, className = "icon icon-sm"): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  for (const d of ICON_PATHS[name]) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

function itemAction(label: string, iconName: IconName, action: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  const text = document.createElement("span");
  text.textContent = label;
  button.append(iconSvg(iconName, "icon icon-xs"), text);
  button.addEventListener("click", action);
  return button;
}

function rowIconButton(iconName: IconName, label: string, action?: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.className = "row-icon-button";
  button.type = "button";
  button.append(iconSvg(iconName, "icon icon-sm"));
  button.title = label;
  button.setAttribute("aria-label", label);
  if (action) button.addEventListener("click", action);
  return button;
}

async function copyItemPassword(id: string, feedbackButton?: HTMLButtonElement): Promise<void> {
  try {
    const item = await getItemDetail(id);
    if (item.protected) {
      renderDetail(item);
      showStatus("Confirm your master password before copying this password.", "neutral");
      return;
    }
    await copySecret(item.password, "Password copied.", feedbackButton);
  } catch (error) {
    showError(error);
  }
}

async function copyItemTotp(item: VaultItemSummary, feedbackButton?: HTMLButtonElement): Promise<void> {
  try {
    if (item.requiresReprompt) {
      renderDetail(await getItemDetail(item.id));
      showStatus("Confirm your master password before copying this code.", "neutral");
      return;
    }
    const data = await request({ type: "vault.totp", id: item.id });
    if (data.type !== "totp") throw new Error("The background worker returned an invalid authenticator code.");
    await copySecret(data.code, "Authenticator code copied.", feedbackButton);
  } catch (error) {
    showError(error);
  }
}

async function editItem(id: string): Promise<void> {
  try {
    const item = await getItemDetail(id);
    if (!item.editable) {
      throw new Error("Editing organization-owned logins is not supported yet.");
    }
    if (item.protected) {
      renderDetail(item);
      showStatus("Confirm your master password before editing this login.", "neutral");
      return;
    }
    selectedItem = item;
    openEditor(item);
  } catch (error) {
    showError(error);
  }
}

function openEditor(item?: VaultItemDetail): void {
  editingId = item?.id ?? null;
  editorTitle.textContent = item ? "Edit login" : "Add login";
  loginName.value = item?.name ?? suggestedSiteName();
  loginUsername.value = item?.username ?? "";
  loginPassword.value = item?.password ?? "";
  loginUri.value = item?.uri ?? editableCurrentUrl();
  loginTotp.value = "";
  loginTotp.placeholder = item?.hasTotp ? "Leave blank to keep the current key" : "Base32 secret or otpauth:// URI";
  loginNotes.value = item?.notes ?? "";
  loginFavorite.checked = item?.favorite ?? false;
  showView("editor");
  loginName.focus();
}

async function saveEditor(): Promise<void> {
  setBusy(editorSubmit, true, "Saving…");
  clearStatus();
  try {
    const totp = loginTotp.value.trim();
    const login = {
      name: loginName.value,
      username: loginUsername.value,
      password: loginPassword.value,
      uri: loginUri.value,
      ...(totp ? { totp } : {}),
      notes: loginNotes.value,
      favorite: loginFavorite.checked,
    };
    const id = editingId;
    const data = await request(id ? { type: "vault.update", id, login } : { type: "vault.create", login });
    if (data.type !== "done") throw new Error("The background worker returned an invalid save response.");
    editorForm.reset();
    editingId = null;
    selectedItem = null;
    showView("vault");
    await loadItems();
    showStatus(id ? "Login updated." : "Login added.", "success");
  } catch (error) {
    showError(error);
  } finally {
    setBusy(editorSubmit, false, "Save login");
  }
}

function editableCurrentUrl(): string {
  if (!currentUrl) return "";
  try {
    const url = new URL(currentUrl);
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : "";
  } catch {
    return "";
  }
}

function suggestedSiteName(): string {
  const value = editableCurrentUrl();
  return value ? new URL(value).hostname.replace(/^www\./, "") : "";
}

function defaultGeneratedPassword(): string {
  return generatePassword(currentGeneratorOptions());
}

function currentGeneratorOptions(): StoredGeneratorOptions {
  return {
    length: Number(generatorLength.value),
    uppercase: generatorUppercase.checked,
    lowercase: generatorLowercase.checked,
    numbers: generatorNumbers.checked,
    symbols: generatorSymbols.checked,
    symbolSet: generatorSymbolSet.value,
  };
}

async function persistGeneratorOptions(): Promise<void> {
  const options = currentGeneratorOptions();
  try {
    const data = await request({ type: "settings.generator", options });
    if (data.type !== "settings") throw new Error("The background worker returned invalid settings.");
    generatorOptions = normalizeGeneratorOptions(data.generatorOptions);
    generatorSymbolSet.value = generatorOptions.symbolSet;
  } catch (error) {
    showError(error);
  }
}

function refreshGeneratedPassword(): void {
  generatorLengthValue.value = generatorLength.value;
  try {
    generatorSymbolSet.disabled = !generatorSymbols.checked;
    const password = generatePassword(currentGeneratorOptions());
    generatorOutput.value = password;
    updatePasswordStrength(password);
    clearStatus();
  } catch (error) {
    generatorOutput.value = "";
    updatePasswordStrength("");
    showError(error);
  }
}

function updatePasswordStrength(password: string): void {
  if (!password) {
    generatorStrengthBar.style.width = "0%";
    generatorStrengthLabel.textContent = "—";
    generatorStrengthLabel.style.color = "var(--muted)";
    return;
  }
  let pool = 0;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/\d/.test(password)) pool += 10;
  if (/[^a-zA-Z\d]/.test(password)) pool += 32;
  const entropy = password.length * Math.log2(Math.max(1, pool));
  const pct = Math.min(100, Math.round((entropy / 128) * 100));
  let label = "Weak";
  let color = "var(--danger)";
  if (entropy >= 100) {
    label = "Excellent";
    color = "var(--success)";
  } else if (entropy >= 72) {
    label = "Strong";
    color = "#60a5fa";
  } else if (entropy >= 48) {
    label = "Fair";
    color = "var(--warning)";
  }
  generatorStrengthBar.style.width = `${pct}%`;
  generatorStrengthBar.style.backgroundColor = color;
  generatorStrengthLabel.textContent = label;
  generatorStrengthLabel.style.color = color;
}

async function authorizeReprompt(): Promise<void> {
  if (!selectedItem) {
    return;
  }
  setBusy(repromptSubmit, true, "Checking…");
  clearStatus();
  try {
    const id = selectedItem.id;
    const data = await request({
      type: "vault.authorize",
      id,
      masterPassword: repromptPassword.value,
    });
    if (data.type !== "done") {
      throw new Error("The background worker returned an invalid authorization response.");
    }
    repromptPassword.value = "";
    await showDetail(id);
    showStatus("Protected fields unlocked for 60 seconds.", "success");
  } catch (error) {
    showError(error);
  } finally {
    setBusy(repromptSubmit, false, "Unlock protected fields");
  }
}

function stopTotpRefresh(): void {
  if (totpInterval !== undefined) {
    clearInterval(totpInterval);
    totpInterval = undefined;
  }
  totpItemId = null;
}

function startTotpRefresh(id: string): void {
  stopTotpRefresh();
  totpItemId = id;
  void refreshTotp();
  totpInterval = window.setInterval(() => {
    if (currentView !== "detail" || totpItemId !== id) {
      stopTotpRefresh();
      return;
    }
    if (totpRemaining <= 1) {
      void refreshTotp();
      return;
    }
    totpRemaining -= 1;
    renderTotpTimer(totpRemaining);
  }, 1000);
}

function renderTotpTimer(seconds: number): void {
  detailTotpTimer.textContent = `${seconds}s`;
  detailTotpTimer.classList.toggle("is-expiring", seconds <= 5);
  detailTotpTimer.hidden = false;
}

async function refreshTotp(): Promise<void> {
  if (!selectedItem?.hasTotp) {
    return;
  }
  const id = selectedItem.id;
  try {
    const data = await request({ type: "vault.totp", id });
    if (data.type !== "totp") {
      throw new Error("The background worker returned an invalid authenticator code.");
    }
    if (totpItemId !== id) return;
    totpRemaining = data.remaining;
    detailTotp.textContent = data.code.replace(/^(\d{3})(\d{3})$/, "$1 $2");
    renderTotpTimer(data.remaining);
  } catch (error) {
    detailTotp.textContent = "Unavailable";
    detailTotpTimer.hidden = true;
    showError(error);
  }
}

async function copyTotp(): Promise<void> {
  if (!selectedItem?.hasTotp) {
    return;
  }
  try {
    const data = await request({ type: "vault.totp", id: selectedItem.id });
    if (data.type !== "totp") {
      throw new Error("The background worker returned an invalid authenticator code.");
    }
    await copySecret(data.code, "Authenticator code copied.", element<HTMLButtonElement>("copy-totp"));
    totpRemaining = data.remaining;
    detailTotp.textContent = data.code.replace(/^(\d{3})(\d{3})$/, "$1 $2");
    renderTotpTimer(data.remaining);
  } catch (error) {
    showError(error);
  }
}

async function fill(id: string): Promise<void> {
  try {
    const data = await request({ type: "vault.fill", id });
    if (data.type !== "fill") {
      throw new Error("The background worker returned an invalid fill response.");
    }
    showStatus(
      `Filled ${[data.username && "username", data.password && "password"].filter(Boolean).join(" and ")}.`,
      "success",
    );
  } catch (error) {
    showError(error);
  }
}

async function syncVault(): Promise<void> {
  clearStatus();
  try {
    const data = await request({ type: "vault.sync" });
    if (data.type !== "sync") {
      throw new Error("The background worker returned an invalid sync response.");
    }
    await refreshState();
    showStatus(`Synced ${data.itemCount} logins.`, "success");
  } catch (error) {
    showError(error);
  }
}

async function lock(): Promise<void> {
  try {
    await request({ type: "auth.lock" });
    selectedItem = null;
    await refreshState();
  } catch (error) {
    showError(error);
  }
}

async function logout(): Promise<void> {
  try {
    await request({ type: "auth.logout" });
    selectedItem = null;
    masterPassword.value = "";
    unlockPassword.value = "";
    await refreshState();
  } catch (error) {
    showError(error);
  }
}

function populateTwoFactor(providers: number[]): void {
  twoFactorProvider.replaceChildren();
  for (const provider of providers.filter((value) => [0, 1, 3, 8].includes(value))) {
    const option = document.createElement("option");
    option.value = String(provider);
    option.textContent = providerName(provider);
    twoFactorProvider.append(option);
  }
  if (twoFactorProvider.options.length === 0) {
    throw new Error("This account requires a two-step login method not supported by this build.");
  }
  updateTwoFactorControls();
}

function updateTwoFactorControls(): void {
  sendEmailCode.hidden = twoFactorProvider.value !== "1";
}

async function requestEmailCode(): Promise<void> {
  setBusy(sendEmailCode, true, "Sending…");
  try {
    const data = await request({
      type: "auth.sendEmailCode",
      baseUrl: normalizeServerEnvironment(serverUrl.value).baseUrl,
      email: email.value,
      masterPassword: masterPassword.value,
    });
    if (data.type !== "done") {
      throw new Error("The background worker returned an invalid email-code response.");
    }
    showStatus("Verification code sent by email.", "success");
    twoFactorToken.focus();
  } catch (error) {
    showError(error);
  } finally {
    setBusy(sendEmailCode, false, "Send email code");
  }
}

function providerName(provider: number): string {
  return ({ 0: "Authenticator app", 1: "Email", 3: "YubiKey", 8: "Recovery code" } as Record<number, string>)[provider] ?? `Method ${provider}`;
}

async function copySecret(value: string, message: string, feedbackButton?: HTMLButtonElement): Promise<void> {
  try {
    if (!value) {
      throw new Error("This field is empty.");
    }
    await navigator.clipboard.writeText(value);
    showStatus(message, "success");
    if (feedbackButton) {
      feedbackButton.replaceChildren(iconSvg("check", "icon icon-sm"));
      feedbackButton.classList.add("is-copied");
      window.setTimeout(() => {
        feedbackButton.replaceChildren(iconSvg("copy", "icon icon-sm"));
        feedbackButton.classList.remove("is-copied");
      }, 1500);
    }
  } catch (error) {
    showError(error);
  }
}

async function activeTabUrl(): Promise<string | undefined> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab?.url;
  } catch {
    return undefined;
  }
}

async function request(value: ExtensionRequest): Promise<ResponseData> {
  const response = (await chrome.runtime.sendMessage(value)) as ExtensionResponse | undefined;
  if (!response) {
    throw new Error("The extension background worker did not respond. Reload the extension.");
  }
  if (!response.ok) {
    throw new Error(response.error);
  }
  return response.data;
}

function showView(name: keyof typeof views): void {
  if (name !== "detail") stopTotpRefresh();
  currentView = name;
  for (const [key, view] of Object.entries(views)) {
    view.hidden = key !== name;
  }
  const unlockedView = ["vault", "generator", "settings", "detail", "editor"].includes(name);
  const mainTab = name === "vault" || name === "generator" || name === "settings";
  document.body.classList.toggle("nav-hidden", !mainTab);
  bottomNav.hidden = !mainTab;
  addLogin.hidden = name !== "vault" && name !== "generator";
  accountAvatar.hidden = !unlockedView;
  statePill.hidden = unlockedView;
  brandMark.hidden = unlockedView;
  headerBack.hidden = name !== "detail" && name !== "editor";
  subtitle.hidden = unlockedView;
  navVault.classList.toggle("active", name === "vault");
  navGenerator.classList.toggle("active", name === "generator");
  accountAvatar.classList.toggle("active", name === "settings");
  appTitle.textContent = ({
    setup: "LeanVault",
    login: "LeanVault",
    locked: "LeanVault",
    vault: "Vault",
    generator: "Generator",
    settings: "Settings",
    detail: "Login",
    editor: editingId ? "Edit login" : "New login",
  } satisfies Record<keyof typeof views, string>)[name];
}

function markState(text: string, style: "neutral" | "success" | "error"): void {
  statePill.textContent = text;
  statePill.className = `pill ${style}`;
}

function serverLabel(baseUrl: string, version?: string): string {
  return version ? `${baseUrl} · server ${version}` : baseUrl;
}

function accountInitials(accountEmail: string): string {
  const local = accountEmail.split("@", 1)[0]?.replace(/[^a-z]/gi, "") ?? "";
  return (local.slice(0, 2) || "LV").toLocaleUpperCase();
}

function setBusy(button: HTMLButtonElement, busy: boolean, label: string): void {
  button.disabled = busy;
  button.textContent = label;
}

function clearStatus(): void {
  if (statusTimer !== undefined) {
    clearTimeout(statusTimer);
    statusTimer = undefined;
  }
  status.textContent = "";
  status.className = "status";
}

function showStatus(message: string, style: "neutral" | "success" | "error"): void {
  clearStatus();
  status.textContent = message;
  status.className = `status ${style === "success" ? "success-text" : style === "error" ? "error-text" : ""}`;
  if (style === "success") {
    statusTimer = window.setTimeout(clearStatus, 3000);
  }
}

function showError(error: unknown): void {
  showStatus(error instanceof Error ? error.message : "Unexpected extension error.", "error");
}

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const value = document.getElementById(id);
  if (!value) {
    throw new Error(`Missing popup element #${id}`);
  }
  return value as T;
}
