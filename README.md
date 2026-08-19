# OpenAI Chat Sessions API (Node.js & Express)

REST API backend-сервіс для керування окремими чат-сесіями з OpenAI. Сервіс зберігає історію діалогів у базі даних (SQLite), передає контекст попередніх повідомлень моделі, фіксує використання токенів та автоматично підраховує накопичену вартість сесії.

---

## 🛠 Технологічний стек
* **Runtime:** Node.js (v18+)
* **Framework:** Express.js
* **База даних:** SQLite3 (з підтримкою foreign keys та індексацією для швидкого пошуку діалогів)
* **LLM SDK:** Офіційний `openai` Node.js SDK
* **Тестування:** Вбудований Node.js Test Runner (`node:test`, `node:assert`)

---

## 🚀 Інструкція із запуску

### 1. Встановлення залежностей
```bash
npm install
```

### 2. Налаштування змінних оточення
Створіть файл `.env` на основі прикладу `.env.example`:
```bash
cp .env.example .env
```
Вкажіть ваш дійсний ключ OpenAI:
```env
PORT=3000
OPENAI_API_KEY=sk-...
DATABASE_PATH=./data/chat_sessions.db
DEFAULT_MODEL=gpt-4o-mini
```

### 3. Запуск сервісу
* **Звичайний запуск:**
  ```bash
  npm start
  ```
* **Режим розробки (watch mode):**
  ```bash
  npm run dev
  ```

### 4. Запуск тестів
```bash
npm test
```

---

## 💰 Моделі, ставки та розрахунок вартості (Pricing)

Розрахунок вартості реалізовано в ізольованому модулі `src/services/pricingService.js`. Тарифи вказані за 1 000 000 токенів (згідно з публічним прайсингом OpenAI):

| Модель | Input ($ / 1M tokens) | Output ($ / 1M tokens) |
| :--- | :--- | :--- |
| **`gpt-4o-mini`** *(Default)* | **$0.15** ($0.00015 / 1k) | **$0.60** ($0.00060 / 1k) |
| **`gpt-4o`** | **$2.50** ($0.00250 / 1k) | **$10.00** ($0.01000 / 1k) |
| **`gpt-4-turbo`** | **$10.00** | **$30.00** |
| **`gpt-3.5-turbo`** | **$0.50** | **$1.50** |

### Формула розрахунку:
$$\text{Total Cost} = \left(\frac{\text{Prompt Tokens}}{1\,000\,000} \times \text{Input Rate}\right) + \left(\frac{\text{Completion Tokens}}{1\,000\,000} \times \text{Output Rate}\right)$$

> **Примітка щодо додаткових категорій токенів:**
> OpenAI SDK у деяких відповідях повертає додаткові поля деталізації (наприклад, `cached_tokens`, `reasoning_tokens`). У поточному релізі розрахунок вартості базується на загальних агрегованих показниках `prompt_tokens` та `completion_tokens`.

---

## 📡 REST API Документація та приклади (cURL)

### 1. Створення нової сесії
`POST /sessions`

**Запит:**
```bash
curl -X POST http://localhost:3000/sessions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gpt-4o-mini",
    "title": "Мій перший чат",
    "system_prompt": "Ти корисний та лаконічний асистент."
  }'
```

**Приклад відповіді (201 Created):**
```json
{
  "id": "e6f47761-0080-4ad3-9d29-6e3e57143ea6",
  "title": "Мій перший чат",
  "model": "gpt-4o-mini",
  "system_prompt": "Ти корисний та лаконічний асистент.",
  "total_prompt_tokens": 0,
  "total_completion_tokens": 0,
  "total_tokens": 0,
  "total_cost": 0,
  "created_at": "2026-08-19 16:45:00",
  "updated_at": "2026-08-19 16:45:00"
}
```

---

### 2. Відправлення повідомлення у сесію
`POST /sessions/:id/messages`

Сервіс автоматично підвантажує всю попередню історію сесії, передає її моделі та повертає згенеровану відповідь із підрахунком витрат.

**Запит:**
```bash
curl -X POST http://localhost:3000/sessions/e6f47761-0080-4ad3-9d29-6e3e57143ea6/messages \
  -H "Content-Type: application/json" \
  -d '{
    "content": "Привіт! Назви 3 основні переваги Node.js."
  }'
```

**Приклад відповіді (201 Created):**
```json
{
  "message": {
    "id": "7b0fa447-920f-4886-9a25-e51c89f5bc3a",
    "session_id": "e6f47761-0080-4ad3-9d29-6e3e57143ea6",
    "role": "assistant",
    "content": "1. Асинхронність та неблокуючий I/O...\n2. Єдина мова (JavaScript) для клієнта і сервера...\n3. Величезна екосистема NPM...",
    "created_at": "2026-08-19T16:45:30.123Z"
  },
  "usage": {
    "prompt_tokens": 28,
    "completion_tokens": 64,
    "total_tokens": 92,
    "cost": 0.0000426,
    "prompt_cost": 0.0000042,
    "completion_cost": 0.0000384
  },
  "session_totals": {
    "total_prompt_tokens": 28,
    "total_completion_tokens": 64,
    "total_tokens": 92,
    "total_cost": 0.0000426
  }
}
```

---

### 3. Отримання сесії, повної історії та накопиченої вартості
`GET /sessions/:id`

**Запит:**
```bash
curl http://localhost:3000/sessions/e6f47761-0080-4ad3-9d29-6e3e57143ea6
```

**Приклад відповіді (200 OK):**
```json
{
  "id": "e6f47761-0080-4ad3-9d29-6e3e57143ea6",
  "title": "Мій перший чат",
  "model": "gpt-4o-mini",
  "system_prompt": "Ти корисний та лаконічний асистент.",
  "total_prompt_tokens": 28,
  "total_completion_tokens": 64,
  "total_tokens": 92,
  "total_cost": 0.0000426,
  "created_at": "2026-08-19 16:45:00",
  "updated_at": "2026-08-19 16:45:30",
  "messages_count": 2,
  "messages": [
    {
      "id": "1b08f4c0-29c8-4770-8b17-eefbf97825d1",
      "session_id": "e6f47761-0080-4ad3-9d29-6e3e57143ea6",
      "role": "user",
      "content": "Привіт! Назви 3 основні переваги Node.js.",
      "prompt_tokens": 0,
      "completion_tokens": 0,
      "total_tokens": 0,
      "cost": 0,
      "created_at": "2026-08-19 16:45:28"
    },
    {
      "id": "7b0fa447-920f-4886-9a25-e51c89f5bc3a",
      "session_id": "e6f47761-0080-4ad3-9d29-6e3e57143ea6",
      "role": "assistant",
      "content": "1. Асинхронність та неблокуючий I/O...",
      "prompt_tokens": 28,
      "completion_tokens": 64,
      "total_tokens": 92,
      "cost": 0.0000426,
      "created_at": "2026-08-19 16:45:30"
    }
  ]
}
```

Також файл із готовими запитами для IDE доступний у [requests.http](requests.http).

---

## 🗄 Схема Бази Даних (SQLite)

```sql
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  title TEXT,
  model TEXT NOT NULL,
  system_prompt TEXT,
  total_prompt_tokens INTEGER DEFAULT 0,
  total_completion_tokens INTEGER DEFAULT 0,
  total_tokens INTEGER DEFAULT 0,
  total_cost REAL DEFAULT 0.0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  prompt_tokens INTEGER DEFAULT 0,
  completion_tokens INTEGER DEFAULT 0,
  total_tokens INTEGER DEFAULT 0,
  cost REAL DEFAULT 0.0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_messages_session_created 
ON messages(session_id, created_at ASC);
```

---

## ⚠️ Відомі обмеження та що свідомо залишено поза scope через таймбокс
1. **Server-Sent Events (Streaming):** Використовується синхронний блокуючий HTTP-запит без посимвольного стрімінгу відповіді (`stream: true`).
2. **Аутентифікація та авторизація користувачів (JWT/Auth):** Сесії ідентифікуються виключно за унікальним `session_id` (UUID).
3. **Автоматичне стискання/саммаризація контексту (Context Compaction):** Передається повна історія повідомлень сесії. Для дуже довгих діалогів (100+ повідомлень) у продакшені варто додати sliding window або генерацію summary.
4. **Rate-limiter для клієнтів:** Відсутній вбудований rate-limiter на рівні Express (наприклад, `express-rate-limit`).
