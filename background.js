// This script runs in the background and handles all API calls.

// TTS functionality removed from background — helpers not needed.


// API Key handling: read from chrome.storage.sync under key `apiKey`.
function fetchApiKey() {
    return new Promise((resolve) => {
        try {
            chrome.storage.sync.get(['apiKey'], (result) => {
                resolve(result.apiKey || '');
            });
        } catch (e) {
            resolve('');
        }
    });
}

// Main message listener to handle requests from the chat UI
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    // We must return true to indicate we will send a response asynchronously
    if (request.type === "geminiSearch") {
        callGeminiSearchAPI(request.query)
            .then(sendResponse)
            .catch(error => sendResponse({ error: error.message }));
        return true;
    } else if (request.type === "geminiCreative") {
        callGeminiCreativeAPI(request.query)
            .then(sendResponse)
            .catch(error => sendResponse({ error: error.message }));
        return true;
    }
});

// API Call 1: Google Search (RAG)
const callGeminiSearchAPI = async (userQuery) => {
    const key = await fetchApiKey();
    if (!key) throw new Error('API key not set. Please open the extension Options page and paste your Google Generative API key.');
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${key}`;
    const payload = {
        contents: [{ parts: [{ text: userQuery }] }],
        tools: [{ "google_search": {} }],
    };

    const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });

    if (!response.ok) throw new Error(`API Error: ${response.status}`);
    const result = await response.json();
    
    const candidate = result.candidates?.[0];
    if (!candidate) {
        if (result.promptFeedback && result.promptFeedback.blockReason) {
            return { role: "assistant", text: `My apologies. My safety filters were triggered. (Reason: ${result.promptFeedback.blockReason})`, sources: [] };
        }
        return { role: "assistant", text: "Sorry, I received an invalid response from the AI.", sources: [] };
    }

    const text = candidate.content?.parts?.[0]?.text;
    if (!text) return { role: "assistant", text: "Sorry, I couldn't generate a response.", sources: [] };

    let sources = [];
    const groundingMetadata = candidate.groundingMetadata;
    if (groundingMetadata && groundingMetadata.groundingAttributions) {
        sources = groundingMetadata.groundingAttributions
            .map(attr => ({ uri: attr.web?.uri, title: attr.web?.title }))
            .filter(source => source.uri && source.title);
    }
    return { role: "assistant", text, sources };
};

// API Call 2: Creative Generation (Standard LLM)
const callGeminiCreativeAPI = async (userQuery) => {
    const key = await fetchApiKey();
    if (!key) throw new Error('API key not set. Please open the extension Options page and paste your Google Generative API key.');
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${key}`;
    const payload = {
        contents: [{ parts: [{ text: userQuery }] }],
        systemInstruction: {
            parts: [{ text: "You are a helpful and creative assistant. Answer the user's prompt concisely." }]
        }
    };

    const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });

    if (!response.ok) throw new Error(`API Error: ${response.status}`);
    const result = await response.json();
    
    const candidate = result.candidates?.[0];
    if (!candidate || !candidate.content?.parts?.[0]?.text) {
         if (result.promptFeedback && result.promptFeedback.blockReason) {
            return { role: "assistant", text: `My apologies. My safety filters were triggered. (Reason: ${result.promptFeedback.blockReason})`, sources: [] };
        }
        return { role: "assistant", text: "Sorry, I couldn't generate a creative response.", sources: [] };
    }

    const text = candidate.content.parts[0].text;
    return { role: "assistant", text, sources: [] };
};

// TTS endpoint removed — this extension no longer requests audio from the API.