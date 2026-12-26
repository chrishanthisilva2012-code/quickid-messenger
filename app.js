import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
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
const loggedInBadge = document.getElementById("logged-in-badge");
const switchUserBtn = document.getElementById("switch-user-btn");
const myIdInput = document.getElementById("my-id-input");
const receiverIdInput = document.getElementById("receiver-id-input");
const messageInput = document.getElementById("message-input");
const sendBtn = document.getElementById("send-btn");
const sendStatus = document.getElementById("send-status");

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

let currentUser = null;
let activeTab = "inbox";
let groupedInbox = {};
let groupedSent = {};
let stopInboxListener = null;
let stopSentListener = null;

function randomCandidateId() {
  return `ID-${Math.floor(1000 + Math.random() * 9000)}`;
}

async function generateUniqueUserId() {
  for (let i = 0; i < 10; i++) {
    const candidate = randomCandidateId();
    const snap = await get(ref(db, `users/${candidate}`));
    if (!snap.exists()) return candidate;
  }
  return `ID-${Date.now().toString().slice(-5)}`;
}

function enterMessenger(user) {
  currentUser = user;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(user));

  idModal.classList.add("hidden");
  signinScreen.classList.add("hidden");
  appScreen.classList.remove("hidden");

  myIdInput.value = user.id;
  loggedInBadge.textContent = `${user.name} (${user.id})`;

  if (stopInboxListener) stopInboxListener();
  if (stopSentListener) stopSentListener();

  stopInboxListener = listenForIncomingMessages(user.id);
  stopSentListener = listenForSentMessages(user.id);
}

// Auto-resume saved ID when reopening the browser/laptop
(async function autoResumeSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || !saved.id) return;

    const snap = await get(ref(db, `users/${saved.id}`));
    if (snap.exists()) {
      const dbUser = snap.val();
      enterMessenger({
        id: saved.id,
        name: dbUser.name || saved.name || "User",
        country: dbUser.country || saved.country || ""
      });
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch (err) {
    console.error("Auto-resume failed:", err);
  }
})();

// 1A. SIGN IN (NEW ID)
signinBtn.addEventListener("click", async () => {
  const name = userNameInput.value.trim();
  const country = userCountryInput.value.trim();

  if (!name || !country) {
    signinError.textContent = "Please enter both your name and country.";
    return;
  }

  signinError.textContent = "Connecting...";
  signinBtn.disabled = true;

  try {
    const newId = await generateUniqueUserId();
    const userObj = { id: newId, name, country };

    await set(ref(db, `users/${newId}`), {
      id: newId,
      name,
      country,
      createdAt: Date.now()
    });

    currentUser = userObj;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(userObj));
    generatedIdDisplay.textContent = newId;
    idModal.classList.remove("hidden");
    signinError.textContent = "";
  } catch (err) {
    signinError.textContent = `Sign-in failed: ${err.code || err.message || err}`;
    console.error(err);
  } finally {
    signinBtn.disabled = false;
  }
});

// 1B. CONTINUE WITH EXISTING SAVED ID
resumeIdBtn.addEventListener("click", async () => {
  const existingId = returningIdInput.value.trim().toUpperCase();
  if (!existingId) {
    signinError.textContent = "Enter your existing ID (e.g. ID-4821).";
    return;
  }

  signinError.textContent = "Checking ID...";
  resumeIdBtn.disabled = true;

  try {
    const snap = await get(ref(db, `users/${existingId}`));
    if (!snap.exists()) {
      signinError.textContent = `No account found for ${existingId}.`;
      return;
    }

    const dbUser = snap.val();
    signinError.textContent = "";
    enterMessenger({
      id: existingId,
      name: dbUser.name || "User",
      country: dbUser.country || ""
    });
  } catch (err) {
    signinError.textContent = `Could not verify ID: ${err.code || err.message || err}`;
    console.error(err);
  } finally {
    resumeIdBtn.disabled = false;
  }
});

// Change ID / Sign out of current session (keeps ID in Firebase)
switchUserBtn.addEventListener("click", () => {
  localStorage.removeItem(STORAGE_KEY);
  currentUser = null;
  if (stopInboxListener) stopInboxListener();
  if (stopSentListener) stopSentListener();
  appScreen.classList.add("hidden");
  signinScreen.classList.remove("hidden");
  signinError.textContent = "";
});

// Copy ID button
copyIdBtn.addEventListener("click", async () => {
  const text = generatedIdDisplay.textContent;
  try {
    await navigator.clipboard.writeText(text);
    copyIdBtn.textContent = "Copied!";
  } catch {
    copyIdBtn.textContent = "Select & copy ID";
  }
  setTimeout(() => (copyIdBtn.textContent = "Copy ID"), 1500);
});

// Continue to main screen
continueBtn.addEventListener("click", () => {
  if (!currentUser) return;
  enterMessenger(currentUser);
});

// 2. SEND MESSAGE
sendBtn.addEventListener("click", async () => {
  const myId = myIdInput.value.trim().toUpperCase();
  const receiverId = receiverIdInput.value.trim().toUpperCase();
  const text = messageInput.value.trim();

  if (!myId || !receiverId || !text) {
    sendStatus.style.color = "#f87171";
    sendStatus.textContent = "Please fill in Your ID, Receiver's ID, and Message.";
    return;
  }

  try {
    let senderName = currentUser ? currentUser.name : "Unknown";
    const senderSnap = await get(ref(db, `users/${myId}`));
    if (senderSnap.exists()) senderName = senderSnap.val().name;

    let receiverName = "Unknown";
    const receiverSnap = await get(ref(db, `users/${receiverId}`));
    if (receiverSnap.exists()) receiverName = receiverSnap.val().name;

    const payload = {
      senderId: myId,
      senderName,
      receiverId,
      receiverName,
      text,
      timestamp: Date.now()
    };

    await push(ref(db, `messages/${receiverId}`), payload);
    await push(ref(db, `sentMessages/${myId}`), payload);

    messageInput.value = "";
    sendStatus.style.color = "#4ade80";
    sendStatus.textContent = `Message sent to ${receiverId}!`;
  } catch (err) {
    sendStatus.style.color = "#f87171";
    sendStatus.textContent = "Failed to send message.";
    console.error(err);
  }
});

// 3. LISTENERS
function listenForIncomingMessages(myId) {
  const dbRef = ref(db, `messages/${myId}`);
  return onValue(dbRef, (snapshot) => {
    groupedInbox = {};
    if (snapshot.exists()) {
      snapshot.forEach((child) => {
        const msg = child.val();
        const sid = msg.senderId || "UNKNOWN";
        if (!groupedInbox[sid]) {
          groupedInbox[sid] = { name: msg.senderName || "Unknown", messages: [] };
        }
        groupedInbox[sid].messages.push(msg);
      });
    }
    if (activeTab === "inbox") renderPeerList();
  });
}

function listenForSentMessages(myId) {
  const dbRef = ref(db, `sentMessages/${myId}`);
  return onValue(dbRef, (snapshot) => {
    groupedSent = {};
    if (snapshot.exists()) {
      snapshot.forEach((child) => {
        const msg = child.val();
        const rid = msg.receiverId || "UNKNOWN";
        if (!groupedSent[rid]) {
          groupedSent[rid] = { name: msg.receiverName || "Unknown", messages: [] };
        }
        groupedSent[rid].messages.push(msg);
      });
    }
    if (activeTab === "sent") renderPeerList();
  });
}

function renderPeerList() {
  const isSent = activeTab === "sent";
  const groups = isSent ? groupedSent : groupedInbox;

  inboxHeading.textContent = isSent ? "Receivers" : "Senders";
  sendersList.replaceChildren();

  const ids = Object.keys(groups);
  if (ids.length === 0) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = isSent ? "No sent messages yet." : "No messages yet.";
    sendersList.appendChild(p);
    return;
  }

  ids.forEach((peerId) => {
    const data = groups[peerId];
    const div = document.createElement("div");
    div.className = "sender-item";

    const nameEl = document.createElement("div");
    nameEl.className = "sender-name";
    nameEl.textContent = data.name;

    const idEl = document.createElement("div");
    idEl.className = "sender-id";
    idEl.textContent = `${peerId} (${data.messages.length})`;

    div.append(nameEl, idEl);
    div.addEventListener("click", () => openThread(peerId, isSent));
    sendersList.appendChild(div);
  });
}

function openThread(peerId, isSent) {
  const groups = isSent ? groupedSent : groupedInbox;
  const data = groups[peerId];
  if (!data) return;

  sendersList.classList.add("hidden");
  messageViewer.classList.remove("hidden");
  viewerSenderTitle.textContent = `${isSent ? "To" : "From"}: ${data.name} (${peerId})`;
  viewerMessages.replaceChildren();

  data.messages.forEach((m) => {
    const bubble = document.createElement("div");
    bubble.className = isSent ? "msg-bubble sent" : "msg-bubble";

    const bodyEl = document.createElement("div");
    bodyEl.textContent = m.text || "";

    const timeEl = document.createElement("div");
    timeEl.className = "msg-time";
    timeEl.textContent = new Date(m.timestamp || Date.now()).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit"
    });

    bubble.append(bodyEl, timeEl);
    viewerMessages.appendChild(bubble);
  });
}

function switchTab(tab) {
  activeTab = tab;
  tabInboxBtn.classList.toggle("active", tab === "inbox");
  tabSentBtn.classList.toggle("active", tab === "sent");
  messageViewer.classList.add("hidden");
  sendersList.classList.remove("hidden");
  renderPeerList();
}

tabInboxBtn.addEventListener("click", () => switchTab("inbox"));
tabSentBtn.addEventListener("click", () => switchTab("sent"));

toggleInboxBtn.addEventListener("click", () => {
  inboxPanel.classList.toggle("hidden");
  if (!inboxPanel.classList.contains("hidden")) renderPeerList();
});

closeViewerBtn.addEventListener("click", () => {
  messageViewer.classList.add("hidden");
  sendersList.classList.remove("hidden");
});
