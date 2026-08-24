let currentSessionId = null;
let currentSessionData = null;

// DOM Elements
const sessionsContainer = document.getElementById('sessions-container');
const messagesContainer = document.getElementById('messages-container');
const emptyState = document.getElementById('empty-state');
const chatForm = document.getElementById('chat-form');
const inputContent = document.getElementById('input-content');
const selectModel = document.getElementById('select-model');
const btnSend = document.getElementById('btn-send');
const sendStatus = document.getElementById('send-status');

const sessionTitle = document.getElementById('session-title');
const sessionBadge = document.getElementById('session-badge');
const iterationBadge = document.getElementById('iteration-badge');
const sessionIdDisplay = document.getElementById('session-id-display');
const statsPanel = document.getElementById('stats-panel');
const statTokens = document.getElementById('stat-tokens');
const statCost = document.getElementById('stat-cost');
const btnResetSession = document.getElementById('btn-reset-session');

// Modal Elements
const btnNewSession = document.getElementById('btn-new-session');
const modalCreate = document.getElementById('modal-create');
const modalClose = document.getElementById('modal-close');
const modalCancel = document.getElementById('modal-cancel');
const formCreateSession = document.getElementById('form-create-session');
const newSessionTitle = document.getElementById('new-session-title');
const newSessionModel = document.getElementById('new-session-model');
const newSessionSystemPrompt = document.getElementById('new-session-system-prompt');

// 1. Initial Load: Fetch All Sessions
async function fetchSessions() {
  try {
    const res = await fetch('/sessions');
    if (!res.ok) throw new Error('Failed to fetch sessions');
    const sessions = await res.json();
    renderSessionsList(sessions);
  } catch (error) {
    console.error('Error fetching sessions:', error);
    sessionsContainer.innerHTML = `<div class="text-xs text-red-400 p-2">Помилка завантаження сесій</div>`;
  }
}

// 2. Render Sessions in Sidebar
function renderSessionsList(sessions) {
  if (!sessions || sessions.length === 0) {
    sessionsContainer.innerHTML = `
      <div class="text-center text-slate-500 py-6 text-xs">
        Сесій поки немає.<br>Натисніть "+ Нова", щоб створити.
      </div>`;
    return;
  }

  sessionsContainer.innerHTML = '';
  sessions.forEach((s) => {
    const isActive = s.id === currentSessionId;
    const item = document.createElement('div');
    item.className = `p-3 rounded-xl cursor-pointer transition flex flex-col space-y-1 border ${
      isActive
        ? 'bg-slate-800/90 border-emerald-500/50 shadow-sm'
        : 'bg-slate-900/50 border-slate-800/80 hover:bg-slate-800/50'
    }`;
    item.onclick = () => loadSession(s.id);

    item.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="font-medium text-sm text-slate-200 truncate">${escapeHtml(s.title || 'Untitled Session')}</span>
        <span class="text-[10px] font-mono bg-slate-800 text-emerald-400 px-1.5 py-0.5 rounded border border-slate-700">$${(s.total_cost || 0).toFixed(5)}</span>
      </div>
      <div class="flex items-center justify-between text-[11px] text-slate-500">
        <span class="font-mono text-[10px]">${s.model}</span>
        <span>Iter: ${s.context_iteration || 1}</span>
      </div>
    `;
    sessionsContainer.appendChild(item);
  });
}

// 3. Load specific session details & active messages
async function loadSession(sessionId) {
  try {
    currentSessionId = sessionId;
    sendStatus.innerText = 'Завантаження історії...';

    const res = await fetch(`/sessions/${sessionId}`);
    if (!res.ok) throw new Error('Failed to load session');
    const data = await res.json();
    currentSessionData = data;

    // Update Header
    sessionTitle.innerText = data.title || 'Untitled Session';
    sessionBadge.classList.remove('hidden');
    sessionBadge.innerText = data.model;
    iterationBadge.classList.remove('hidden');
    iterationBadge.innerText = `Iter: ${data.context_iteration || 1}`;
    sessionIdDisplay.innerText = `ID: ${data.id}`;

    // Update Stats
    statsPanel.classList.remove('hidden');
    statTokens.innerText = `${data.total_tokens || 0} (${data.total_prompt_tokens || 0} in / ${data.total_completion_tokens || 0} out)`;
    statCost.innerText = `$${(data.total_cost || 0).toFixed(6)}`;

    // Set model selector default
    selectModel.value = data.model;

    // Render Messages
    renderMessages(data.messages || []);
    sendStatus.innerText = '';

    // Re-render sidebar to highlight active
    fetchSessions();
  } catch (error) {
    console.error('Error loading session:', error);
    sendStatus.innerText = 'Помилка завантаження сесії';
  }
}

// 4. Render Active Context Messages
function renderMessages(messages) {
  if (!messages || messages.length === 0) {
    emptyState.classList.remove('hidden');
    messagesContainer.innerHTML = '';
    messagesContainer.appendChild(emptyState);
    return;
  }

  emptyState.classList.add('hidden');
  messagesContainer.innerHTML = '';

  messages.forEach((msg) => {
    const isUser = msg.role === 'user';
    const wrapper = document.createElement('div');
    wrapper.className = `flex flex-col ${isUser ? 'items-end' : 'items-start'} space-y-1`;

    const bubble = document.createElement('div');
    bubble.className = `max-w-2xl rounded-2xl px-4 py-3 text-sm shadow-md leading-relaxed whitespace-pre-wrap ${
      isUser
        ? 'bg-emerald-600 text-white rounded-br-none'
        : 'bg-slate-900 border border-slate-800 text-slate-100 rounded-bl-none'
    }`;
    bubble.innerText = msg.content;

    // Meta subtext (tokens & cost for assistant)
    const meta = document.createElement('div');
    meta.className = 'text-[11px] text-slate-500 px-1 font-mono flex items-center space-x-2';
    
    const timeStr = new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (isUser) {
      meta.innerHTML = `<span>${timeStr}</span>`;
    } else {
      meta.innerHTML = `
        <span class="text-slate-400 font-semibold">${msg.model || 'LLM'}</span>
        <span>•</span>
        <span>${msg.total_tokens || 0} токенів</span>
        <span>•</span>
        <span class="text-emerald-400 font-bold">$${(msg.cost || 0).toFixed(6)}</span>
        <span>•</span>
        <span>${timeStr}</span>
      `;
    }

    wrapper.appendChild(bubble);
    wrapper.appendChild(meta);
    messagesContainer.appendChild(wrapper);
  });

  // Scroll to bottom
  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// 5. Send Message Handler
chatForm.onsubmit = async (e) => {
  e.preventDefault();
  const content = inputContent.value.trim();
  const selectedModel = selectModel.value;

  if (!content) return;
  if (!currentSessionId) {
    alert('Будь ласка, спочатку створіть або оберіть сесію!');
    return;
  }

  // Disable inputs while sending
  btnSend.disabled = true;
  inputContent.disabled = true;
  sendStatus.innerHTML = `<i class="fa-solid fa-spinner fa-spin text-emerald-400 mr-1"></i> Очікування відповіді OpenAI (${selectedModel})...`;

  // Optimistic UI for user message
  const tempUserMsg = {
    role: 'user',
    content: content,
    created_at: new Date().toISOString(),
  };
  const currentMessages = currentSessionData?.messages || [];
  renderMessages([...currentMessages, tempUserMsg]);

  try {
    const res = await fetch(`/sessions/${currentSessionId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: content,
        model: selectedModel,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || 'Error communicating with server');
    }

    // Clear input & reload full session
    inputContent.value = '';
    await loadSession(currentSessionId);
    sendStatus.innerText = 'Відповідь отримана.';
    setTimeout(() => { sendStatus.innerText = ''; }, 3000);
  } catch (error) {
    console.error('Send error:', error);
    sendStatus.innerHTML = `<span class="text-red-400"><i class="fa-solid fa-triangle-exclamation mr-1"></i> ${escapeHtml(error.message)}</span>`;
  } finally {
    btnSend.disabled = false;
    inputContent.disabled = false;
    inputContent.focus();
  }
};

// Enter key submit handling
inputContent.onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    chatForm.dispatchEvent(new Event('submit'));
  }
};

// 6. Reset Session Context Handler
btnResetSession.onclick = async () => {
  if (!currentSessionId) return;

  const confirmReset = confirm(
    'Очистити поточний контекст сесії?\n\n- ID сесії залишиться незмінним.\n- Накопичена вартість почнеться з $0.00.\n- Нові повідомлення підуть із чистого контексту.'
  );
  if (!confirmReset) return;

  try {
    sendStatus.innerText = 'Очищення контексту...';
    const res = await fetch(`/sessions/${currentSessionId}/reset`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('Reset failed');
    await loadSession(currentSessionId);
    sendStatus.innerText = 'Контекст успішно очищено!';
    setTimeout(() => { sendStatus.innerText = ''; }, 3000);
  } catch (error) {
    alert(`Помилка Reset: ${error.message}`);
    sendStatus.innerText = '';
  }
};

// 7. Create Session Modal Handlers
btnNewSession.onclick = () => {
  newSessionTitle.value = `Сесія ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  newSessionSystemPrompt.value = '';
  modalCreate.classList.remove('hidden');
  newSessionTitle.focus();
};

const closeModal = () => modalCreate.classList.add('hidden');
modalClose.onclick = closeModal;
modalCancel.onclick = closeModal;

formCreateSession.onsubmit = async (e) => {
  e.preventDefault();
  const title = newSessionTitle.value.trim();
  const model = newSessionModel.value;
  const system_prompt = newSessionSystemPrompt.value.trim();

  try {
    const res = await fetch('/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        model,
        system_prompt: system_prompt || undefined,
      }),
    });

    if (!res.ok) throw new Error('Failed to create session');
    const created = await res.json();
    closeModal();
    await fetchSessions();
    await loadSession(created.id);
  } catch (error) {
    alert(`Помилка створення сесії: ${error.message}`);
  }
};

function escapeHtml(text) {
  if (!text) return '';
  return text.replace(/[&<>"']/g, function(m) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m];
  });
}

// Auto-load on startup
window.onload = async () => {
  await fetchSessions();
};
