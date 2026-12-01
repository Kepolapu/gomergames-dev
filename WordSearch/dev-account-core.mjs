// Shared account decisions, kept independent of Firebase and the page for testing.
export const POLICY_VERSION = "2026-09-18";
// Drafts from the deployed v2 signup form accepted this exact policy. Keep
// their historical acceptance fixed when a future policy version changes.
const LEGACY_SIGNUP_POLICY_VERSION = "2026-09-18";
// Retired browser-wide lock, kept only to clean up older releases.
export const AGE_KEY = "wordSearch.dev.account.age.v2";
export const SCREEN_MS = 30 * 60 * 1000;
export const ACCOUNT_SIGNOUT_KEY = "wordSearch.dev.account.signout.v1";
export const DISPLAY_NAME_MAX_LENGTH = 24;

// Names are labels, not credentials or unique account identifiers.
export function normalizeDisplayName(value) {
  if (typeof value !== "string" || /[\u0000-\u001f\u007f-\u009f]/u.test(value)) throw accountError("account/invalid-display-name");
  const name = value.trim().replace(/\s+/gu, " ");
  if (!name || name.length > DISPLAY_NAME_MAX_LENGTH) throw accountError("account/invalid-display-name");
  return name;
}

export function hasPlayerIdentity(profile) {
  try {
    return normalizeDisplayName(profile?.displayName) === profile.displayName &&
      typeof profile.playerNumber === "string" && /^[0-9]{8}$/.test(profile.playerNumber);
  } catch { return false; }
}

export function generatePlayerNumber(random = globalThis.crypto) {
  const values = new Uint32Array(1);
  // Rejection sampling avoids bias; Firestore reserves the number atomically.
  const range = 90000000, limit = Math.floor(0x100000000 / range) * range;
  do { random.getRandomValues(values); } while (values[0] >= limit);
  return String(10000000 + values[0] % range);
}

export function accountError(code) {
  return Object.assign(new Error(code), { code });
}

export function ageBand(value) {
  if (!/^\d{1,3}$/.test(String(value))) throw accountError("account/invalid-age");
  const age = Number(value);
  if (age > 120) throw accountError("account/invalid-age");
  return age < 13 ? "under13" : age < 18 ? "13-17" : "18+";
}

export function createAgeGate(storage, now = Date.now) {
  let evidence = null;
  // Screening belongs to this attempt, never to everyone sharing the browser.
  try { storage.removeItem(AGE_KEY); }
  catch { /* An old lock is ignored even when browser storage is unavailable. */ }
  function blocked() {
    return evidence?.band === "under13";
  }
  function record(band) {
    // Keep only the band and screening time in memory, never a numeric age.
    evidence = { band, at: now(), version: 2, method: "self-reported-age" };
    return band;
  }
  return {
    blocked,
    screen(value) {
      if (blocked()) throw accountError("account/under13");
      return record(ageBand(value));
    },
    confirm13Plus(answer) {
      if (blocked()) throw accountError("account/under13");
      if (typeof answer !== "boolean") throw accountError("account/age-required");
      return record(answer ? "13+" : "under13");
    },
    requireEligible() {
      if (blocked()) throw accountError("account/under13");
      if (!evidence || evidence.band === "under13" || now() < evidence.at || now() - evidence.at >= SCREEN_MS) {
        throw accountError("account/age-required");
      }
      return { ...evidence };
    },
    clear() { evidence = null; },
  };
}

export function createSignupEvidence(storage) {
  const key = (uid) => `wordSearch.dev.account.signup.v2.${uid}`;
  return {
    save(uid, evidence) {
      try { storage.setItem(key(uid), JSON.stringify(evidence)); }
      catch { throw accountError("account/storage-unavailable"); }
    },
    read(uid) {
      try {
        const item = JSON.parse(storage.getItem(key(uid)) || "null");
        return ["13+", "13-17", "18+"].includes(item?.band) ? item : null;
      } catch { throw accountError("account/storage-unavailable"); }
    },
    clear(uid) { try { storage.removeItem(key(uid)); } catch { /* can retry local cleanup later */ } },
  };
}

// Signup already collected this evidence before email verification. Unlike a
// new age-screening attempt, a saved draft does not expire after 30 minutes.
export function signupCompletionEvidence(evidence, now = Date.now()) {
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence) ||
      !["13+", "13-17", "18+"].includes(evidence.band) || evidence.version !== 2 ||
      evidence.method !== "self-reported-age" || !Number.isFinite(evidence.at) ||
      evidence.at < 0 || !Number.isFinite(now) || evidence.at > now) return null;
  const legacyKeys = ["band", "at", "version", "method", "displayName"];
  const legacy = !Object.hasOwn(evidence, "termsVersion") &&
    Object.keys(evidence).length === legacyKeys.length && legacyKeys.every(key => Object.hasOwn(evidence, key));
  const termsVersion = Object.hasOwn(evidence, "termsVersion") ? evidence.termsVersion
    : legacy ? LEGACY_SIGNUP_POLICY_VERSION : null;
  if (termsVersion !== POLICY_VERSION) return null;
  try {
    return { band: evidence.band, at: evidence.at, version: 2, method: "self-reported-age",
      displayName: normalizeDisplayName(evidence.displayName), termsVersion };
  } catch { return null; }
}

export function hasAccountEvidence(profile) {
  return profile?.eligibility?.version === 2 &&
    profile.eligibility.method === "self-reported-age" &&
    ["13+", "13-17", "18+"].includes(profile.eligibility.ageBand) &&
    profile.terms?.version === POLICY_VERSION && Boolean(profile.terms?.acceptedAt);
}

// An existing marker blocks account setup regardless of its stored status.
// Only the trusted backend can create it; malformed/future statuses fail closed.
export function deletionMarkerStatus(snapshot) {
  if (!snapshot.exists()) return null;
  return snapshot.data()?.status === "complete" ? "complete" : "deleting";
}

export function profilePatch(evidence, serverTimestamp) {
  if (!["13+", "13-17", "18+"].includes(evidence?.band)) throw accountError("account/age-required");
  return {
    schemaVersion: 2,
    updatedAt: serverTimestamp(),
    eligibility: { ageBand: evidence.band, version: 2, method: "self-reported-age", recordedAt: serverTimestamp() },
    terms: { version: POLICY_VERSION, acceptedAt: serverTimestamp() },
  };
}

export function createDeletionJournal(storage) {
  const key = (uid) => `wordSearch.dev.account.delete.v1.${uid}`;
  return {
    pending(uid) {
      try { return storage.getItem(key(uid)) !== null; }
      catch { throw accountError("account/storage-unavailable"); }
    },
    begin(uid) {
      try { storage.setItem(key(uid), "pending"); }
      catch { throw accountError("account/storage-unavailable"); }
    },
    finish(uid) {
      // Remote deletion has already succeeded; failed local cleanup must not reverse its result.
      try { storage.removeItem(key(uid)); } catch { /* a stale marker contains no profile data */ }
    },
  };
}

export async function deleteAccountSafely({ user, password, journal, isCurrent, reauthenticate, refreshToken, invokeDeletion, onPending }) {
  const assertCurrent = () => { if (!isCurrent(user.uid)) throw accountError("account/session-changed"); };
  assertCurrent();
  await reauthenticate(user, password);
  assertCurrent();
  // The callable checks auth_time. Send a fresh token after password reauthentication.
  await refreshToken(user);
  assertCurrent();
  journal.begin(user.uid);
  onPending();
  // The trusted backend deletes profile descendants before the Auth identity.
  // Keep the local pending marker until it confirms the whole operation.
  const result = await invokeDeletion();
  if (result?.deleted !== true) throw accountError("account/deletion-unconfirmed");
  journal.finish(user.uid);
}
