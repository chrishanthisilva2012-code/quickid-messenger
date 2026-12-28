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

// Elements
const signinScreen = document.getElementById("signin-screen");
const userNameInput = document.getElementById("user-name");
const userCountryInput = document.getElementById("user-country");
const signinBtn = document.getElementById("signin-btn");
const returningIdInput = document.getElementById("returning-id-input");
const resumeIdBtn = document.getElementById("resume-id-btn");
const signinError = document.getElementById("signin-error");

const idModal = document.getElementById("id-modal");
const generatedIdDisplay = document.getElementById("generated-id-display");
const copyIdBtn = document.getElementById("copy-id-btn");
const continueBtn = document.getElementById("continue-btn");

const appScreen = document.getElementById("app-screen");
const toggleInboxBtn = document.getElementById("toggle-inbox-btn");
const inboxPanel = document.getElementById("inbox-panel");
const tabInboxBtn = document.getElementById("tab-inbox-btn");
const tabSentBtn = document.getElementById("tab-sent-btn");
const inboxHeading = document.getElementById("inbox-heading");
const sendersList = document.getElementById("senders-list");
const messageViewer = document.getElementById("message-viewer");
const viewerSenderTitle = document.getElementById("viewer-sender-title");
const viewerMessages = document.getElementById("viewer-messages");
const closeViewerBtn = document.getElementById("close-viewer-btn");

const loggedInBadge = document.getElementById("logged-in-badge");
const switchUserBtn = document.getElementById("switch-user-btn");
const myIdInput = document.getElementById("my-id-input");
const receiverIdInput = document.getElementById("receiver-id-input");
const messageInput = document.getElementById("message-input");
const sendBtn = document.getElementById("send-btn");
const sendStatus = document.getElementById("send-status");

let currentUser = null;
let pendingProfile = null;
let activeTab = "inbox";
let inboxData = {};
let sentData = {};
let inboxUnsub = null;
let sentUnsub = null;

function generateId() {
  return `ID-${Math.floor(1000 + Math.random() * 9000)}`;
}

async function ensureAuth() {
  if (auth.currentUser) return auth.currentUser;
  const cred = await signInAnonymously(auth);
  return cred.user;
}

function setError(msg) {
  if (signinError) signinError.textContent = msg || "";
}

function setSendStatus(msg, isError = false) {
  if (!sendStatus) return;
  sendStatus.textContent = msg || "";
  sendStatus.style.color = isError ? "#fb7185" : "#34d399";
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function detachListeners() {
  if (typeof inboxUnsub === "function") inboxUnsub();
  if (typeof sentUnsub === "function") sentUnsub();
  inboxUnsub = null;
  sentUnsub = null;
}

function groupByPeer(records, isSent) {
  const groups = {};
  if (!records) return groups;

  for (const [key, item] of Object.entries(records)) {
    const peerId = isSent ? (item.toId || "UNKNOWN") : (item.fromId || "UNKNOWN");
    const peerName = isSent ? (item.toName || peerId) : (item.fromName || peerId);
    if (!groups[peerId]) {
      groups[peerId] = { peerId, peerName, messages: [] };
    }
    groups[peerId].messages.push({ id: key, ...item });
  }

  for (const group of Object.values(groups)) {
    group.messages.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  }
  return groups;
}

function renderSendersList() {
  if (!sendersList) return;
  const isSent = activeTab === "sent";
  const source = isSent ? sentData : inboxData;
  const groups = groupByPeer(source, isSent);
  const entries = Object.values(groups);

  if (inboxHeading) {
    inboxHeading.textContent = isSent ? "Recipients" : "Senders";
  }

  sendersList.innerHTML = "";
  if (entries.length === 0) {
    sendersList.innerHTML = `<p class="muted">${isSent ? "No sent messages yet." : "No messages yet."}</p>`;
    return;
  }

  for (const group of entries) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sender-item";
    btn.innerHTML = `
      <span class="sender-name">${escapeHtml(group.peerName)}</span>
      <span class="sender-meta">${escapeHtml(group.peerId)} · ${group.messages.length} msg</span>
    `;
    btn.addEventListener("click", () => openConversation(group));
    sendersList.appendChild(btn);
  }
}

function openConversation(group) {
  if (!messageViewer || !viewerSenderTitle || !viewerMessages) return;
  const isSent = activeTab === "sent";
  viewerSenderTitle.textContent = `LINK // ${group.peerName} [${group.peerId}]`;
  viewerMessages.innerHTML = "";

  for (const msg of group.messages) {
    const div = document.createElement("div");
    div.className = "message-bubble";
    const timeStr = msg.timestamp ? new Date(msg.timestamp).toLocaleString() : "";
    const label = isSent
      ? `TX → ${msg.toName || group.peerName} (${msg.toId || group.peerId})`
      : `RX ← ${msg.fromName || group.peerName} (${msg.fromId || group.peerId})`;

    div.innerHTML = `
      <div class="msg-header">
        <span>${escapeHtml(label)}</span>
      </div>
      <div class="msg-text">${escapeHtml(msg.text || "")}</div>
      <small class="msg-time">${escapeHtml(timeStr)}</small>
    `;
    viewerMessages.appendChild(div);
  }

  messageViewer.classList.remove("hidden");
}

function attachMailboxes(userId) {
  detachListeners();

  inboxUnsub = onValue(ref(db, `messages/${userId}`), (snap) => {
    inboxData = snap.val() || {};
    renderSendersList();
  });

  sentUnsub = onValue(ref(db, `sentMessages/${userId}`), (snap) => {
    sentData = snap.val() || {};
    renderSendersList();
  });
}

function enterApp(profile) {
  currentUser = profile;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  setError("");

  signinScreen?.classList.add("hidden");
  idModal?.classList.add("hidden");
  appScreen?.classList.remove("hidden");

  if (loggedInBadge) {
    loggedInBadge.textContent = `${profile.name} (${profile.id})`;
  }
  if (myIdInput) {
    myIdInput.value = profile.id;
  }

  attachMailboxes(profile.id);
}

async function handleCreateNewId() {
  const name = userNameInput?.value.trim();
  const country = userCountryInput?.value.trim();

  if (!name || !country) {
    setError("Please enter both your name and country.");
    return;
  }

  try {
    setError("Authenticating device...");
    const authUser = await ensureAuth();

    let id = generateId();
    for (let i = 0; i < 10; i++) {
      const snap = await get(ref(db, `users/${id}`));
      if (!snap.exists()) break;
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
    pendingProfile = profile;
    setError("");

    if (generatedIdDisplay) generatedIdDisplay.textContent = id;
    idModal?.classList.remove("hidden");
  } catch (err) {
    setError(`Could not create ID: ${err.message}`);
  }
}

async function handleResumeId() {
  const rawId = returningIdInput?.value.trim().toUpperCase();
  if (!rawId) {
    setError("Please enter your saved ID.");
    return;
  }

  try {
    setError("Checking device lock...");
    const authUser = await ensureAuth();
    const snap = await get(ref(db, `users/${rawId}`));

    if (!snap.exists()) {
      setError("ID not found.");
      return;
    }

    const profile = snap.val();
    if (!profile.uid) {
      setError("This older ID has no device lock. Create a new ID to use UID lock.");
      return;
    }
    if (profile.uid !== authUser.uid) {
      setError("This ID is locked to another device or browser.");
      return;
    }

    enterApp(profile);
  } catch (err) {
    setError(`Sign-in failed: ${err.message}`);
  }
}

async function handleSendMessage() {
  if (!currentUser) return;
  const receiverId = receiverIdInput?.value.trim().toUpperCase();
  const text = messageInput?.value.trim();

  if (!receiverId || !text) {
    setSendStatus("Enter a receiver ID and message.", true);
    return;
  }

  try {
    await ensureAuth();
    const recipientSnap = await get(ref(db, `users/${receiverId}`));
    if (!recipientSnap.exists()) {
      setSendStatus(`Receiver ${receiverId} does not exist.`, true);
      return;
    }

    const recipient = recipientSnap.val();
    const payload = {
      fromId: currentUser.id,
      fromName: currentUser.name,
      toId: receiverId,
      toName: recipient.name,
      text,
      timestamp: Date.now()
    };

    const msgRef = push(ref(db, `messages/${receiverId}`));
    await set(msgRef, payload);
    await set(ref(db, `sentMessages/${currentUser.id}/${msgRef.key}`), payload);

    if (messageInput) messageInput.value = "";
    setSendStatus(`Sent to ${recipient.name} (${receiverId}).`);
  } catch (err) {
    setSendStatus(`Send failed: ${err.message}`, true);
  }
}

function handleSwitchUser() {
  detachListeners();
  currentUser = null;
  pendingProfile = null;
  localStorage.removeItem(STORAGE_KEY);
  appScreen?.classList.add("hidden");
  inboxPanel?.classList.add("hidden");
  messageViewer?.classList.add("hidden");
  signinScreen?.classList.remove("hidden");
  setError("");
}

signinBtn?.addEventListener("click", handleCreateNewId);
resumeIdBtn?.addEventListener("click", handleResumeId);

copyIdBtn?.addEventListener("click", async () => {
  const id = generatedIdDisplay?.textContent || "";
  if (!id) return;
  try {
    await navigator.clipboard.writeText(id);
    copyIdBtn.textContent = "Copied!";
    setTimeout(() => {
      copyIdBtn.textContent = "Copy ID";
    }, 1500);
  } catch {
    // ignore clipboard errors
  }
});

continueBtn?.addEventListener("click", () => {
  if (pendingProfile) {
    enterApp(pendingProfile);
  }
});

toggleInboxBtn?.addEventListener("click", () => {
  inboxPanel?.classList.toggle("hidden");
});

tabInboxBtn?.addEventListener("click", () => {
  activeTab = "inbox";
  tabInboxBtn.classList.add("active");
  tabSentBtn?.classList.remove("active");
  messageViewer?.classList.add("hidden");
  renderSendersList();
});

tabSentBtn?.addEventListener("click", () => {
  activeTab = "sent";
  tabSentBtn.classList.add("active");
  tabInboxBtn?.classList.remove("active");
  messageViewer?.classList.add("hidden");
  renderSendersList();
});

closeViewerBtn?.addEventListener("click", () => {
  messageViewer?.classList.add("hidden");
});

switchUserBtn?.addEventListener("click", handleSwitchUser);
sendBtn?.addEventListener("click", handleSendMessage);

onAuthStateChanged(auth, async (user) => {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!user || !saved) return;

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
