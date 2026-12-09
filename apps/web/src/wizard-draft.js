export const WIZARD_DRAFT_STORAGE_KEY = "configuration-platform:wizard-draft:v1";

function getStorage(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function readWizardDraft(storage) {
  try {
    const store = getStorage(storage);
    const raw = store?.getItem(WIZARD_DRAFT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed?.version !== 1 || !parsed.values || typeof parsed.values !== "object" || Array.isArray(parsed.values)) {
      return {};
    }
    return parsed.values;
  } catch {
    return {};
  }
}

export function writeWizardDraft(values, storage) {
  try {
    const store = getStorage(storage);
    if (!store?.setItem) return false;
    store.setItem(WIZARD_DRAFT_STORAGE_KEY, JSON.stringify({ version: 1, values }));
    return true;
  } catch {
    return false;
  }
}
