# AI Website Assistant — Setup & API Key

This extension uses Google's Generative Language API (Gemini) to provide search, generation and TTS features. To use it you must create a free API key in your Google Cloud project and save it to the extension's storage.

This README explains step-by-step how to:

- Create a Google Cloud API key for the Generative Language API
- Enable billing and the Generative API if required
- Load the extension unpacked in Chrome/Edge for development
- Save the API key using the extension Options page (stored in `chrome.storage.sync`)

---

## 1) Create a Google Cloud project & API key

1. Open the Google Cloud Console: https://console.cloud.google.com/
2. Create or select a project.
3. Enable billing for the project (some Generative API features require billing).
4. Enable the Generative Language API (search for "Generative Language API" in the **APIs & Services → Library** and enable it for your project).
5. Navigate to **APIs & Services → Credentials**.
6. Click **Create credentials → API key**.
7. Copy the newly-created API key string; you'll paste it into the extension.

Notes:
- If your project restricts keys by HTTP referrers or IPs, you may need to allow requests from your extension. For local testing, you can leave restrictions off or add appropriate restrictions later.

---

## 2) Load the extension unpacked (development)

1. Open Chrome (or Edge) and go to `chrome://extensions`.
2. Turn on **Developer mode** (top-right).
3. Click **Load unpacked** and choose this project folder (the folder containing `manifest.json`).
4. The extension should appear in the list. If there are errors, click **Errors** to see details.

---

## 3) Save the API key in the extension (Options page)

This extension provides an Options page to save the API key to `chrome.storage.sync` so the background service worker can use it.

1. Open the extension's details page in `chrome://extensions` and click **Extension options** (or right-click the extension's toolbar icon → **Options**).
2. In the **API Key** input paste the key you copied from Google Cloud.
3. Click **Save**. The extension stores the key in `chrome.storage.sync` under the key `apiKey`.
4. If you ever need to remove the key, use the **Clear** button on the same Options page.

Troubleshooting:
- If saving fails, make sure the extension is loaded unpacked and you're viewing the Options page for the correct extension.
- If the background requests still return an authentication error, verify the saved key by re-opening the Options page.

---

## 4) Run the extension

1. With the extension loaded and the API key saved, open any website.
2. Click the floating robot button to open the chat UI.
3. Ask questions or click the brainstorm/search buttons.

If you see a message about the API key missing, open the Options page and confirm the key is present.

---

## 5) Security & production notes

- Do NOT commit your API key to version control. If you accidentally commit it, rotate the key in Google Cloud immediately.
- Consider using restricted API keys (HTTP referrers, IP restrictions) or using a small backend proxy to keep the key off client devices in production.
- Passing keys in URL query parameters (the extension currently appends `?key=...`) can expose keys in logs. If possible, use an Authorization header.

---

## 6) Optional: Setting the key programmatically

If you prefer not to use the Options UI, you can set the key from the console on any extension page using the Chrome extensions API. Example (run in background console or extension UI console):

```js
chrome.storage.sync.set({ apiKey: 'YOUR_KEY_HERE' }, () => console.log('saved'));
```

Or to remove it:

```js
chrome.storage.sync.remove(['apiKey'], () => console.log('removed'));
```

---

If you'd like, I can also:

- Switch to using an Authorization header instead of query param for better security (if the API accepts it).
- Add a short README section demonstrating how to rotate a compromised key.
- Add a small UI confirmation that key validity is OK (a small test call when saving the key).

Tell me which of those you'd like next.