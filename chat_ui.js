// ---[ START: Vanilla JS Application ]---
// All JavaScript code is now in this separate file.

// TTS removed — no helper functions here.


// ---[ START: Main App Logic ]---
document.addEventListener('DOMContentLoaded', () => {
    
    // --- State ---
    let domain = "current page";
    let isLoading = false;

    // --- DOM Elements ---
    const chatContainer = document.getElementById('chat-container');
    const chatInput = document.getElementById('chat-input');
    const searchButton = document.getElementById('search-button');
    const brainstormButton = document.getElementById('brainstorm-button');
    const formContainer = document.querySelector('.chat-input-form');
    const headerDomainSpan = document.getElementById('header-domain-span');
    const emptyChatDomainSpan = document.getElementById('empty-chat-domain-span');
    const headerIcon = document.querySelector('.header-icon'); // Using 'R' for Robot

    // --- Initialization ---
    try {
        const urlParams = new URLSearchParams(window.location.search);
        domain = urlParams.get('domain') || "current page";
        headerDomainSpan.textContent = domain;
        emptyChatDomainSpan.textContent = domain;
    } catch (e) {
        console.error("Could not parse domain:", e);
    }

    // --- Loading State ---
    function setLoading(loading) {
        isLoading = loading;
        searchButton.disabled = loading;
        brainstormButton.disabled = loading;
        chatInput.disabled = loading;

        if (loading) {
            // Show spinner on the active button, but we don't know which one was clicked yet
        } else {
            // Reset both buttons to their icons
            searchButton.innerHTML = '➤';
            brainstormButton.innerHTML = '✨';
        }
    }

    // --- Add Message to UI ---
    function addMessageToUI(role, text, sources = []) {
        // Remove empty chat placeholder
        const emptyChat = document.querySelector('.empty-chat');
        if (emptyChat) {
            emptyChat.remove();
        }
        
        // Remove existing loading indicator
        const loadingIndicator = document.getElementById('loading-indicator');
        if (loadingIndicator) {
            loadingIndicator.remove();
        }
        
        const row = document.createElement('div');
        row.className = `message-row ${role}`;
        
        const bubble = document.createElement('div');
        bubble.className = `message-bubble ${role}`;
        
        const textElement = document.createElement('p');
        textElement.textContent = text;
        bubble.appendChild(textElement);
        
        // (TTS/play button removed) — assistant messages are text-only.
        
        // Add sources
        if (sources && sources.length > 0) {
            const sourcesContainer = document.createElement('div');
            sourcesContainer.className = 'sources-container';
            
            const sourcesTitle = document.createElement('h4');
            sourcesTitle.className = 'sources-title';
            sourcesTitle.textContent = 'Sources:';
            sourcesContainer.appendChild(sourcesTitle);
            
            const sourcesList = document.createElement('div');
            sourcesList.className = 'sources-list';
            
            sources.forEach(source => {
                const link = document.createElement('a');
                link.className = 'source-link';
                link.href = source.uri;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.title = source.title;
                
                link.innerHTML = `<span>${source.title}</span>`;
                sourcesList.appendChild(link);
            });
            
            sourcesContainer.appendChild(sourcesList);
            bubble.appendChild(sourcesContainer);
        }
        
        row.appendChild(bubble);
        chatContainer.appendChild(row);
        
        // Scroll to bottom
        chatContainer.scrollTop = chatContainer.scrollHeight;
    }

    function showLoadingIndicator() {
        const emptyChat = document.querySelector('.empty-chat');
        if (emptyChat) {
            emptyChat.remove();
        }

        const row = document.createElement('div');
        row.className = 'message-row assistant';
        row.id = 'loading-indicator';
        
        const bubble = document.createElement('div');
        bubble.className = 'message-bubble assistant';
        
        const loadingDots = document.createElement('div');
        loadingDots.className = 'loading-bubble';
        loadingDots.innerHTML = '<div class="loading-dot"></div><div class="loading-dot"></div><div class="loading-dot"></div>';
        
        bubble.appendChild(loadingDots);
        row.appendChild(bubble);
        chatContainer.appendChild(row);
        chatContainer.scrollTop = chatContainer.scrollHeight;
    }
    
    // --- API Call Handlers ---
    async function handleSearch() {
        const query = chatInput.value.trim();
        if (!query || isLoading) return;
        
        setLoading(true);
        searchButton.innerHTML = '<span class="spinner"></span>';
        addMessageToUI('user', query);
        showLoadingIndicator();
        
        const finalSearchQuery = `${query} site:${domain}`;
        
        try {
            const response = await chrome.runtime.sendMessage({
                type: "geminiSearch",
                query: finalSearchQuery
            });
            if (response.error) throw new Error(response.error);
            addMessageToUI('assistant', response.text, response.sources);
        } catch (error) {
            console.error("Search error:", error);
            addMessageToUI('assistant', `Sorry, an error occurred: ${error.message}`);
        } finally {
            setLoading(false);
            chatInput.value = ''; // Clear input
        }
    }
    
    async function handleBrainstorm() {
        const query = chatInput.value.trim();
        if (!query || isLoading) return;
        
        setLoading(true);
        brainstormButton.innerHTML = '<span class="spinner"></span>';
        addMessageToUI('user', query);
        showLoadingIndicator();
        
        const creativeQuery = `In the context of the website "${domain}", please brainstorm or answer the following: ${query}`;

        try {
            const response = await chrome.runtime.sendMessage({
                type: "geminiCreative",
                query: creativeQuery
            });
            if (response.error) throw new Error(response.error);
            addMessageToUI('assistant', response.text, []);
        } catch (error) {
            console.error("Brainstorm error:", error);
            addMessageToUI('assistant', `Sorry, an error occurred: ${error.message}`);
        } finally {
            setLoading(false);
            chatInput.value = ''; // Clear input
        }
    }
    
    // TTS/play audio removed — no handlePlayAudio function.

    // --- Event Listeners ---
    searchButton.addEventListener('click', handleSearch);
    brainstormButton.addEventListener('click', handleBrainstorm);
    
    // Handle 'Enter' key press in input
    chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault(); // Prevent new line
            handleSearch(); // Default action is search
        }
    });
    
    // No TTS: no click handler for play buttons

});
// ---[ END: Main App Logic ]---