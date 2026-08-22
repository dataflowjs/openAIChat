# OpenAI Chat Sessions API (Node.js & Express)

REST API backend-сервіс для керування окремими чат-сесіями з OpenAI. Сервіс зберігає історію діалогів у базі даних (SQLite), передає контекст попередніх повідомлень моделі, підтримує динамічний вибір моделі на рівні повідомлення, очищення контексту (Reset) зі збереженням ID сесії, фіксує використання токенів та автоматично підраховує накопичену вартість активного контексту.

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

Кожне повідомлення розраховується за ставкою саме тієї моделі, яка була використана при запиті.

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
  "context_iteration": 1,
  "total_prompt_tokens": 0,
  "total_completion_tokens": 0,
  "total_tokens": 0,
  "total_cost": 0,
  "created_at": "2026-08-22 09:15:00",
  "updated_at": "2026-08-22 09:15:00"
}
```

---

### 2. Відправлення повідомлення у сесію (з опцією вибору моделі)
`POST /sessions/:id/messages`

Сервіс автоматично підвантажує активну історію поточної ітерації сесії, передає її моделі та повертає згенеровану відповідь із підрахунком витрат відповідно до обраної моделі.

**Запит (використання дефолтної моделі):**
```bash
curl -X POST http://localhost:3000/sessions/e6f47761-0080-4ad3-9d29-6e3e57143ea6/messages \
  -H "Content-Type: application/json" \
  -d '{
    "content": "Привіт! Назви 3 основні переваги Node.js."
  }'
```

**Запит (з динамічною зміною моделі на `gpt-4o`):**
```bash
curl -X POST http://localhost:3000/sessions/e6f47761-0080-4ad3-9d29-6e3e57143ea6/messages \
  -H "Content-Type: application/json" \
  -d '{
    "content": "Проаналізуй першу перевагу більш детально.",
    "model": "gpt-4o"
  }'
```

**Приклад відповіді (201 Created):**
```json
{
  "message": {
    "id": "7b0fa447-920f-4886-9a25-e51c89f5bc3a",
    "session_id": "e6f47761-0080-4ad3-9d29-6e3e57143ea6",
    "context_iteration": 1,
    "model": "gpt-4o",
    "role": "assistant",
    "content": "1. Асинхронність та неблокуючий I/O...",
    "created_at": "2026-08-22T09:17:30.123Z"
  },
  "usage": {
    "model": "gpt-4o",
    "prompt_tokens": 40,
    "completion_tokens": 20,
    "total_tokens": 60,
    "cost": 0.0003,
    "prompt_cost": 0.0001,
    "completion_cost": 0.0002
  },
  "session_totals": {
    "context_iteration": 1,
    "total_prompt_tokens": 40,
    "total_completion_tokens": 20,
    "total_tokens": 60,
    "total_cost": 0.0003
  }
}
```

---

### 3. Очищення контексту сесії (Reset)
`POST /sessions/:id/reset`

* Session ID залишається незмінним.
* Активний лічильник вартості (`total_cost`) та токенів скидається до 0.
* Наступне повідомлення почнеться з чистого контексту.
* Повідомлення попереднього контексту ізолюються та маркуються попередньою ітерацією (`context_iteration`), зберігаючи аудит-слід.

**Запит:**
```bash
curl -X POST http://localhost:3000/sessions/e6f47761-0080-4ad3-9d29-6e3e57143ea6/reset
```

**Приклад відповіді (200 OK):**
```json
{
  "message": "Session context reset successfully.",
  "session": {
    "id": "e6f47761-0080-4ad3-9d29-6e3e57143ea6",
    "title": "Мій перший чат",
    "model": "gpt-4o-mini",
    "system_prompt": "Ти корисний та лаконічний асистент.",
    "context_iteration": 2,
    "total_prompt_tokens": 0,
    "total_completion_tokens": 0,
    "total_tokens": 0,
    "total_cost": 0,
    "messages_count": 0,
    "messages": []
  }
}
```

---

### 4. Отримання активної історії сесії
`GET /sessions/:id`

**Запит:**
```bash
curl http://localhost:3000/sessions/e6f47761-0080-4ad3-9d29-6e3e57143ea6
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
  context_iteration INTEGER DEFAULT 1,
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
  context_iteration INTEGER DEFAULT 1,
  model TEXT,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  prompt_tokens INTEGER DEFAULT 0,
  completion_tokens INTEGER DEFAULT 0,
  total_tokens INTEGER DEFAULT 0,
  cost REAL DEFAULT 0.0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_messages_session_iteration_created 
ON messages(session_id, context_iteration, created_at ASC);
```

---

## 💡 Рішення щодо Reset та Pricing
1. **Збереження попередніх повідомлень (Soft-reset via `context_iteration`):**
   Ми обрали архітектурне рішення не видаляти фізично старі репліки через `DELETE`, а маркувати їх ітерацією контексту (`context_iteration`). Це захищає від випадкової втрати даних користувача, зберігає історію аудиту та білінгу, водночас гарантуючи, що в активний контекст запитів OpenAI та вибірку `GET /sessions/:id` потрапляють виключно повідомлення поточної ітерації, а вартість починається строго з 0.
2. **Model-Specific Pricing Override:**
   Параметр `model` у `POST /messages` валідується за білим списком підтримуваних моделей (`gpt-4o-mini`, `gpt-4o`, `gpt-4-turbo`, `gpt-3.5-turbo`). Вартість кожного запиту вираховується індивідуально за тарифом фактично використаної моделі та накопичується в активний баланс сесії.
