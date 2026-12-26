import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getDatabase,
  ref,
  set,
  push,
  get,
  onValue
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyAGctcCrnK30fw842bRZj0tVbY3je2D2e0",
  authDomain: "quickid-messenger.firebaseapp.com",
  databaseURL: "https://quickid-messenger-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "quickid-messenger",
  storageBucket: "quickid-messenger.firebasestorage.app",
  messagingSenderId: "457010889674",
  appId: "1:457010889674:web:94738fa06dbf2c55b0c533",
  measurementId: "G-C8HT0QH4DC"
};

const STORAGE_KEY = "quickid_current_user";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

let currentUser = null;
let currentAuthUser = null;
let inboxUnsub = null;
let sentUnsub = null;

function generateId() {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `ID-${num}`;
}

async function ensureAnonymousAuth() {
  if (auth.currentUser) {
    currentAuthUser = auth.currentUser;
    return auth.currentUser;
  }
  const cred = await signInAnonymously(auth);
  currentAuthUser = cred.user;
  return cred.user;
}

function showStatus(el, msg, isError = false) {
  if (!el) return;
  el.textContent = msg;
  el.style.color = isError ? "#e11d48" : "#0f766e";
}

function detachListeners() {
  if (typeof inboxUnsub === "function") inboxUnsub();
  if (typeof sentUnsub === "function") sentUnsub();
  inboxUnsub = null;
  sentUnsub = null;
}

function renderMessages(container, snapshotVal, emptyText, isSent = false) {
  if (!container) return;
  container.innerHTML = "";

  if (!snapshotVal) {
    container.innerHTML = `<p class="empty">${emptyText}</p>`;
    return;
  }

  const items = Object.entries(snapshotVal)
    .map(([key, val]) => ({ id: key, ...val }))
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  for (const item of items) {
    const card = document.createElement("div");
    card.className = "msg-card";
    const peerLabel = isSent
      ? `To: ${item.toName || ""} (${item.toId || ""})`
      : `From: ${item.fromName || ""} (${item.fromId || ""})`;
    const timeStr = item.timestamp
      ? new Date(item.timestamp).toLocaleString()
      : "";

    card.innerHTML = `
      <div class="msg-meta">
        <strong>${peerLabel}</strong>
        <span>${timeStr}</span>
      </div>
      <div class="msg-body">${escapeHtml(item.text || "")}</div>
    `;
    container.appendChild(card);
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function attachMailboxes(userId) {
  detachListeners();

  const inboxEl = document.getElementById("inboxList");
  const sentEl = document.getElementById("sentList");

  const inboxRef = ref(db, `messages/${userId}`);
  const sentRef = ref(db, `sentMessages/${userId}`);

  inboxUnsub = onValue(inboxRef, (snap) => {
    renderMessages(inboxEl, snap.val(), "No messages in your inbox yet.", false);
  });

  sentUnsub = onValue(sentRef, (snap) => {
    renderMessages(sentEl, snap.val(), "No sent messages yet.", true);
  });
}

function enterApp(profile) {
  currentUser = profile;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));

  const authView = document.getElementById("authView");
  const appView = document.getElementById("appView");
  if (authView) authView.classList.add("hidden");
  if (appView) appView.classList.remove("hidden");

  const badge = document.getElementById("currentUserBadge");
  if (badge) {
    badge.textContent = `${profile.name} · ${profile.id} (${profile.country})`;
  }

  attachMailboxes(profile.id);
}

async function handleCreateId(e) {
  e.preventDefault();
  const statusEl = document.getElementById("authStatus");
  const name = document.getElementById("createName")?.value.trim();
  const country = document.getElementById("createCountry")?.value.trim();

  if (!name || !country) {
    showStatus(statusEl, "Enter both your name and country.", true);
    return;
  }

  try {
    showStatus(statusEl, "Authenticating device...");
    const authUser = await ensureAnonymousAuth();

    let id = generateId();
    for (let i = 0; i < 10; i++) {
      const existing = await get(ref(db, `users/${id}`));
      if (!existing.exists()) break;
      id = generateId();
    }

    const profile = {
      id,
      name,
      country,
      createdAt: Date.now(),
      uid: authUser.uid
    };

    await set(ref(db, `users/${id}`), profile);
    showStatus(statusEl, `Created ${id} and locked to this device.`);
    enterApp(profile);
  } catch (err) {
    showStatus(statusEl, `Could not create ID: ${err.message}`, true);
  }
}

async function handleLoginId(e) {
  e.preventDefault();
  const statusEl = document.getElementById("authStatus");
  const rawId = document.getElementById("loginId")?.value.trim().toUpperCase();

  if (!rawId) {
    showStatus(statusEl, "Enter your ID (e.g., ID-1234).", true);
    return;
  }

  try {
    showStatus(statusEl, "Checking device lock...");
    const authUser = await ensureAnonymousAuth();
    const snap = await get(ref(db, `users/${rawId}`));

    if (!snap.exists()) {
      showStatus(statusEl, "ID not found.", true);
      return;
    }

    const profile = snap.val();
    if (!profile.uid) {
      showStatus(
        statusEl,
        "This legacy ID has no device lock. Create a new ID to use strict UID lock.",
        true
      );
      return;
    }

    if (profile.uid !== authUser.uid) {
      showStatus(statusEl, "This ID is locked to another device/browser.", true);
      return;
    }

    enterApp(profile);
  } catch (err) {
    showStatus(statusEl, `Sign-in failed: ${err.message}`, true);
  }
}

async function handleSendMessage(e) {
  e.preventDefault();
  const statusEl = document.getElementById("sendStatus");
  const toId = document.getElementById("recipientId")?.value.trim().toUpperCase();
  const text = document.getElementById("messageText")?.value.trim();

  if (!currentUser) return;
  if (!toId || !text) {
    showStatus(statusEl, "Enter a recipient ID and message.", true);
    return;
  }

  try {
    await ensureAnonymousAuth();
    const recipientSnap = await get(ref(db, `users/${toId}`));
    if (!recipientSnap.exists()) {
      showStatus(statusEl, `Recipient ${toId} does not exist.`, true);
      return;
    }

    const recipient = recipientSnap.val();
    const timestamp = Date.now();
    const payload = {
      fromId: currentUser.id,
      fromName: currentUser.name,
      toId,
      toName: recipient.name,
      text,
      timestamp
    };

    const inboxMsgRef = push(ref(db, `messages/${toId}`));
    await set(inboxMsgRef, payload);

    await set(ref(db, `sentMessages/${currentUser.id}/${inboxMsgRef.key}`), payload);

    document.getElementById("messageText").value = "";
    showStatus(statusEl, `Sent to ${toId}.`);
  } catch (err) {
    showStatus(statusEl, `Send failed: ${err.message}`, true);
  }
}

function handleLogout() {
  detachListeners();
  currentUser = null;
  localStorage.removeItem(STORAGE_KEY);
  document.getElementById("appView")?.classList.add("hidden");
  document.getElementById("authView")?.classList.remove("hidden");
}

function setupTabs() {
  const inboxTab = document.getElementById("inboxTab");
  const sentTab = document.getElementById("sentTab");
  const inboxList = document.getElementById("inboxList");
  const sentList = document.getElementById("sentList");

  inboxTab?.addEventListener("click", () => {
    inboxTab.classList.add("active");
    sentTab?.classList.remove("active");
    inboxList?.classList.remove("hidden");
    sentList?.classList.add("hidden");
  });

  sentTab?.addEventListener("click", () => {
    sentTab.classList.add("active");
    inboxTab?.classList.remove("active");
    sentList?.classList.remove("hidden");
    inboxList?.classList.add("hidden");
  });
}

document.getElementById("createForm")?.addEventListener("submit", handleCreateId);
document.getElementById("loginForm")?.addEventListener("submit", handleLoginId);
document.getElementById("sendForm")?.addEventListener("submit", handleSendMessage);
document.getElementById("logoutBtn")?.addEventListener("click", handleLogout);
setupTabs();

onAuthStateChanged(auth, async (user) => {
  currentAuthUser = user;
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved || !user) return;

  try {
    const parsed = JSON.parse(saved);
    const snap = await get(ref(db, `users/${parsed.id}`));
    if (snap.exists() && snap.val().uid === user.uid) {
      enterApp(snap.val());
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }
});
