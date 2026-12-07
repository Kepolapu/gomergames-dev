import { normalizeAvatarId } from './avatars.mjs';
import {connectDevFirebase} from './dev-firebase.mjs';
import {assertDevConnection,assertUid,requireTester} from './dev-target.mjs';
import {stageWordSearchSave} from './dev-stage.mjs';

// Account observation stays independent of gameplay and the cloud rollout flag.
// This non-identifying hint is written by login.js only after account sign-in
// or creation. A guest visit must not load the Firebase SDK to check Auth.
export const ACCOUNT_SESSION_FLAG = 'wordSearch.dev.account.session.v1';
export const ACCOUNT_SIGNOUT_KEY = 'wordSearch.dev.account.signout.v1';

function bounded(promise, message = 'Account checking did not respond.') {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(message), { code: 'unavailable' })), 8000);
  })]).finally(() => clearTimeout(timer));
}
function signOutRequested(storage) {
  try { return !!storage?.getItem(ACCOUNT_SIGNOUT_KEY); } catch { return false; }
}

function clearAccountSessionHint(storage) {
  try { storage?.removeItem(ACCOUNT_SESSION_FLAG); }
  catch { /* Inaccessible storage is treated as no account hint next time. */ }
}

const connectFirebase = connectDevFirebase;

// Writes are conditional whole snapshots. A retry of a confirmed write ID is
// harmless; a different parent is a conflict that the player must resolve.
// Firestore does not promise to preserve object key order.
function equalValue(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object' ||
      Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length &&
    keys.every(key => Object.hasOwn(right, key) && equalValue(left[key], right[key]));
}

function checkpointDelta(previous, next) {
  if (!previous?.maps || !next?.maps || next.revision < previous.revision ||
      !previous.progression?.tracks || !next.progression?.tracks ||
      previous.progression.version !== next.progression.version) return null;
  const changed = (before, after) => Object.keys(after).filter(key => !equalValue(before[key], after[key]));
  if (Object.keys(previous.maps).some(key => !Object.hasOwn(next.maps, key))) return null;
  const mapIds = changed(previous.maps, next.maps);
  return { mapIds, progressionChanged: !equalValue(previous.progression, next.progression) };
}

export function createFirebaseTransport(uid, connect = connectFirebase, allowed = () => true) {
  assertUid(uid);
  let checkpointsAvailable = true;
  const fail = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra });
  const check = connection => {
    assertDevConnection(connection);
    const {auth}=connection;
    if (!allowed() || auth.currentUser?.uid !== uid || !auth.currentUser.emailVerified) {
      throw fail('cloud/account-unavailable', 'Sign in to this account again to sync.');
    }
  };
  const bounded = promise => {
    let timer;
    return Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(fail('unavailable', 'Cloud saving did not respond.')), 12000);
    })]).finally(() => clearTimeout(timer));
  };
  return Object.freeze({
    async read() {
      const connection = await bounded(connect()); check(connection);
      const {auth,db,sdk,core}=connection;
      await requireTester(connection); check(connection);
      const profile = await bounded(sdk.getDocFromServer(sdk.doc(db, 'users', uid))); check(connection);
      const value = profile.exists() ? profile.data() : null;
      if (value?.schemaVersion !== 2 || !core.hasAccountEvidence(value) || !core.hasPlayerIdentity(value) ||
          typeof value?.terms?.acceptedAt?.toMillis !== 'function') {
        throw fail('cloud/profile-required', 'Finish account setup before syncing progress.');
      }
      const result = await bounded(sdk.getDocFromServer(sdk.doc(db, 'users', uid, 'saves', 'wordSearch')));
      check(connection);
      return result.exists() ? result.data() : null;
    },
    async commit(envelope) {
      const connection = await bounded(connect()); check(connection);
      const {auth,db,sdk}=connection;
      await requireTester(connection); check(connection);
      const ref = sdk.doc(db, 'users', uid, 'saves', 'wordSearch');
      const parentMatches = current => {
        if ((current?.writeId || '') !== envelope.parentWriteId) {
          throw fail('cloud/conflict', 'Progress changed on another device.', { remote: current });
        }
      };
      const save = delta => bounded(sdk.runTransaction(db, async transaction => {
        check(connection);
        const snapshot = await transaction.get(ref); check(connection);
        const current = snapshot.exists() ? snapshot.data() : null;
        if (current?.writeId === envelope.writeId) return;
        parentMatches(current);
        if (delta) {
          const fields = { writeId: envelope.writeId, parentWriteId: envelope.parentWriteId,
            updatedAt: sdk.serverTimestamp(), checkpoint: true };
          for (const key of ['revision', 'activeDifficulty', 'chest', 'wallet']) {
            if (!equalValue(current.state[key], envelope.state[key])) fields['state.' + key] = envelope.state[key];
          }
          for (const id of delta.mapIds) fields['state.maps.' + id] = envelope.state.maps[id];
          if (delta.progressionChanged) fields['state.progression'] = envelope.state.progression;
          transaction.update(ref, fields);
        } else transaction.set(ref, {
          schemaVersion: 2, createdAt: current?.createdAt || sdk.serverTimestamp(),
          updatedAt: sdk.serverTimestamp(), writeId: envelope.writeId,
          parentWriteId: envelope.parentWriteId, state: envelope.state,
        });
      }, { maxAttempts: 3 }));
      const stage = value => stageWordSearchSave({sdk, db, uid, envelope:value, check:()=>check(connection)});
      let saved = false;
      if (checkpointsAvailable && envelope.parentWriteId && envelope.writeId.length <= 122) {
        const snapshot = await bounded(sdk.getDocFromServer(ref)); check(connection);
        const current = snapshot.exists() ? snapshot.data() : null;
        if (current?.writeId === envelope.writeId) return this.read();
        parentMatches(current);
        const delta = checkpointDelta(current?.state, envelope.state);
        if (delta) {
          const state = {...envelope.state,
            maps: Object.fromEntries(delta.mapIds.map(id => [id, envelope.state.maps[id]]))};
          if (!delta.progressionChanged) delete state.progression;
          // A distinct proof ID leaves the full-stage retry usable on older rules.
          // Existing validators check every changed map and any changed progression.
          try {
            await stage({...envelope, writeId:envelope.writeId + '_delta', state});
            await save(delta);
            saved = true;
          }
          catch (failure) {
            if (!['permission-denied', 'cloud/invalid-stage'].includes(failure?.code)) throw failure;
            checkpointsAvailable = false;
          }
        }
      }
      if (!saved) {
        check(connection);
        await stage(envelope);
        await save(null);
      }
      // A server read is the acknowledgment. If this fails, the persisted write
      // ID lets the controller recognize the committed write on reconnection.
      return this.read();
    },
  });
}

export async function watchAccount(onChange, connect = connectFirebase, storage = globalThis.localStorage) {
  let active = true, generation = 0, unsubscribe = () => {}, refresh = null;
  let checking = null;
  onChange({ status: 'checking' });
  try {
    const connection = await bounded(connect());
    assertDevConnection(connection);
    const {auth,db,sdk,core}=connection;
    if (!active) return () => {};
    const isCurrent = (user, turn) => active && turn === generation &&
      !signOutRequested(storage) && auth.currentUser?.uid === user.uid;
    const verifyAccount = async user => {
      const turn = ++generation;
      if (!user || signOutRequested(storage)) {
        clearAccountSessionHint(storage);
        onChange({ status: 'guest' });
        if (user) void sdk.signOut(auth).catch(() => {});
        return;
      }
      onChange({ status: 'checking', uid: user.uid });
      try {
        assertUid(user.uid);
        await bounded(sdk.reload(user));
        if (!isCurrent(user, turn)) return;
        if (!user.emailVerified) { onChange({ status: 'setup' }); return; }
        await bounded(requireTester(connection,user));
        if (!isCurrent(user, turn)) return;
        // Check the trusted deletion marker before treating either a verified or
        // unverified session as an account that can still be set up.
        const marker = await bounded(sdk.getDocFromServer(sdk.doc(db, 'accountDeletions', user.uid)));
        if (!isCurrent(user, turn)) return;
        const deletion = core.deletionMarkerStatus(marker);
        if (deletion === 'complete') {
          clearAccountSessionHint(storage);
          onChange({ status: 'deleted' });
          return;
        }
        // A deletion started on this device, even before its marker is visible.
        if (deletion || core.createDeletionJournal(storage).pending(user.uid)) {
          onChange({ status: 'deleting' });
          return;
        }
        if (!isCurrent(user, turn)) return;
        if (!user.emailVerified) { onChange({ status: 'setup' }); return; }
        await bounded(user.getIdToken(true));
        const profile = await bounded(sdk.getDocFromServer(sdk.doc(db, 'users', user.uid)));
        if (!isCurrent(user, turn)) return;
        const value = profile.exists() ? profile.data() : null;
        const avatarId = normalizeAvatarId(value?.avatarId);
        onChange(core.hasAccountEvidence(value) && core.hasPlayerIdentity(value)
          ? { status: 'verified', uid: user.uid, displayName: value.displayName, playerNumber: value.playerNumber,
            ...(value.avatarId === avatarId ? { avatarId } : {}) }
          : { status: 'setup' });
      } catch {
        if (isCurrent(user, turn)) {
          let pending = false;
          try { pending = core.createDeletionJournal(storage).pending(user.uid); } catch { /* Status remains unknown. */ }
          onChange({ status: pending ? 'deleting' : 'unavailable', uid: user.uid });
        }
      }
    };
    // Safari can emit focus, pageshow and visibilitychange together. Share a
    // check for the same user instead of invalidating each pending server read.
    const checkAccount = user => {
      if (checking && checking.user === user && !signOutRequested(storage)) return checking.promise;
      const job = { user, promise: null };
      checking = job;
      job.promise = verifyAccount(user).finally(() => { if (checking === job) checking = null; });
      return job.promise;
    };
    refresh = () => checkAccount(auth.currentUser);
    unsubscribe = sdk.onAuthStateChanged(auth, checkAccount);
  } catch {
    refresh = null;
    if (active) onChange({ status: 'unavailable' });
  }
  return Object.assign(() => { active = false; ++generation; unsubscribe(); }, { refresh });
}

export async function startAccountSession(onChange, { connect = connectFirebase, storage, events = globalThis.window, retry = {} } = {}) {
  let active = true, starting = null, stopAccount = null, generation = 0, signedOut = false;
  let retryTimer = null, retryAttempt = 0;
  const retryDelays = retry.delaysMs || [2000, 5000, 15000, 30000];
  const later = retry.setTimeout || globalThis.setTimeout;
  const cancel = retry.clearTimeout || globalThis.clearTimeout;
  const canRetry = retry.canRun || (() => events?.document?.visibilityState !== 'hidden' && globalThis.navigator?.onLine !== false);
  const clearRetry = () => { if (retryTimer !== null) cancel(retryTimer); retryTimer = null; };
  function scheduleRetry() {
    if (!active || signedOut || retryTimer !== null) return;
    const delay = retryDelays[Math.min(retryAttempt++, retryDelays.length - 1)];
    retryTimer = later(() => {
      retryTimer = null;
      if (!active || signedOut) return;
      if (canRetry()) void refresh();
      else scheduleRetry();
    }, delay);
    retryTimer?.unref?.();
  }
  const publish = state => {
    if (!active) return;
    if (state.status === 'unavailable') scheduleRetry();
    else if (state.status !== 'checking') { clearRetry(); retryAttempt = 0; }
    onChange(state);
  };
  const stopWatching = () => {
    ++generation; starting = null;
    stopAccount?.(); stopAccount = null;
  };
  const signOut = () => { signedOut = true; stopWatching(); publish({ status: 'guest' }); };
  async function refresh() {
    if (!active) return;
    clearRetry();
    try {
      storage ||= globalThis.localStorage;
      if (signedOut || signOutRequested(storage) || storage?.getItem(ACCOUNT_SESSION_FLAG) !== '1') {
        stopWatching();
        publish({ status: 'guest' });
        return;
      }
    } catch {
      // Browser storage can throw before Firebase starts. Do not infer sign-in.
      stopWatching();
      publish({ status: 'unavailable' });
      return;
    }
    if (stopAccount?.refresh) return stopAccount.refresh();
    if (starting) return starting;
    const turn = ++generation;
    const job = watchAccount(state => { if (turn === generation) publish(state); }, connect, storage);
    starting = job;
    const stop = await job;
    if (starting === job) starting = null;
    if (active && turn === generation) stopAccount = stop;
    else stop();
  }
  const onReturn = () => { void refresh(); };
  const onVisible = () => { if (events.document?.visibilityState !== 'hidden') onReturn(); };
  const onStorage = event => {
    // Only an explicit sign-in from another page can release this page's
    // in-memory sign-out guard, even when browser storage refused the marker.
    if ((event.key === ACCOUNT_SESSION_FLAG && event.newValue === '1') ||
        (event.key === ACCOUNT_SIGNOUT_KEY && event.newValue === null)) {
      try { if (!signOutRequested(storage) && storage?.getItem(ACCOUNT_SESSION_FLAG) === '1') signedOut = false; }
      catch { /* Stay signed out until account state is readable. */ }
    }
    if (event.key === null || event.key === ACCOUNT_SESSION_FLAG || event.key === ACCOUNT_SIGNOUT_KEY ||
        event.key === 'wordSearch.dev.lastIdentity.v1' || event.key === 'wordSearch.dev.account.age.v2' ||
        event.key?.startsWith('wordSearch.dev.account.delete.v1.')) onReturn();
  };
  // Auth listeners alone do not notice server-side deletion or email verification.
  // A cold guest still loads no Firebase code until an account hint appears.
  for (const name of ['focus', 'pageshow', 'online']) events?.addEventListener(name, onReturn);
  events?.addEventListener('storage', onStorage);
  events?.document?.addEventListener('visibilitychange', onVisible);
  await refresh();
  return Object.assign(() => {
    active = false;
    clearRetry();
    stopWatching();
    for (const name of ['focus', 'pageshow', 'online']) events?.removeEventListener(name, onReturn);
    events?.removeEventListener('storage', onStorage);
    events?.document?.removeEventListener('visibilitychange', onVisible);
  }, { refresh, signOut });
}

if (typeof window !== 'undefined' && window.document) {
  const identityKey = 'wordSearch.dev.lastAccount.v1';
  const identityLabelKey = 'wordSearch.dev.lastIdentity.v1';
  let latest = { status: 'checking' }, accountSession, signOutDuringStartup = false;
  const publish = state => {
    latest = state;
    window.dispatchEvent(new CustomEvent('wordsearch-account-state', { detail: state }));
  };
  window.WordSearchAccount = Object.freeze({
    transport: uid => createFirebaseTransport(uid, connectFirebase,
      () => latest.status === 'verified' && latest.uid === uid),
    refresh: () => accountSession?.refresh(),
    async signOut() {
      let hadDevAccount=!!latest.uid;
      try { hadDevAccount ||= localStorage.getItem(ACCOUNT_SESSION_FLAG)==='1'; } catch {}
      // The durable intent and immediate event stop uploads before Auth yields.
      // If Firebase cannot load offline, its next initialization honors the intent.
      signOutDuringStartup = !accountSession;
      accountSession?.signOut();
      try {
        localStorage.setItem(ACCOUNT_SIGNOUT_KEY, `${Date.now()}-${Math.random()}`);
        localStorage.removeItem(ACCOUNT_SESSION_FLAG);
        localStorage.removeItem(identityKey);
        localStorage.removeItem(identityLabelKey);
      } catch { /* This page still switches to guest immediately. */ }
      publish({ status: 'guest' });
      if (!hadDevAccount) return;
      try { const { auth, sdk } = await bounded(connectFirebase()); await sdk.signOut(auth); }
      catch { /* Pending sign-out remains durable for the next connection. */ }
    },
  });
  void startAccountSession(state => {
    if (signOutDuringStartup) return;
    let detail = state.uid && state.uid === latest.uid && ['checking', 'unavailable'].includes(state.status)
      ? { ...latest, ...state } : state;
    try {
      if (state.status === 'checking' && state.uid && localStorage.getItem(identityKey) !== state.uid) {
        localStorage.removeItem(identityKey);
      }
      if (state.status === 'verified') {
        localStorage.setItem(identityKey, state.uid);
        localStorage.setItem(identityLabelKey, JSON.stringify({ uid: state.uid, displayName: state.displayName,
          playerNumber: state.playerNumber,
          ...(state.avatarId === normalizeAvatarId(state.avatarId) ? { avatarId: state.avatarId } : {}) }));
      }
      if (['guest', 'deleted', 'setup', 'deleting'].includes(state.status)) {
        localStorage.removeItem(identityKey); localStorage.removeItem(identityLabelKey);
      }
      if (['checking', 'unavailable'].includes(state.status) && localStorage.getItem(ACCOUNT_SESSION_FLAG) === '1') {
        const uid = state.uid || localStorage.getItem(identityKey);
        if (uid) {
          const label = JSON.parse(localStorage.getItem(identityLabelKey) || 'null');
          detail = { ...detail, ...(label?.uid === uid ? { ...label, avatarId: normalizeAvatarId(label.avatarId) } : {}), uid,
            ...(state.status === 'unavailable' ? { offline: true } : {}) };
        }
      }
    } catch { /* Without a local identity hint, account data stays closed offline. */ }
    publish(detail);
  }).then(session => {
    accountSession = session;
    if (signOutDuringStartup) { signOutDuringStartup = false; session.signOut(); }
  });
}
