// This script is injected into every page.

(function() {
    // 1. Create the toggle button (draggable along left/right sides)
    const BASE_MARGIN = 20; // base distance from edge when snapped
    const EXTRA_PUSH = 8; // extra inward push to avoid scrollbars
    const BTN_SIZE = 60; // px

    function getScrollbarWidth() {
        return Math.max(0, window.innerWidth - document.documentElement.clientWidth);
    }
    function getRightMargin() {
        return BASE_MARGIN + EXTRA_PUSH + getScrollbarWidth();
    }
    function getLeftMargin() {
        return BASE_MARGIN;
    }

    const chatButton = document.createElement('button');
    chatButton.className = 'ai-chat-button';
    chatButton.innerHTML = `<i class="fa-solid fa-robot"></i>`; // Font Awesome icon
    Object.assign(chatButton.style, {
        position: 'fixed',
        width: BTN_SIZE + 'px',
        height: BTN_SIZE + 'px',
        borderRadius: '50%',
        backgroundColor: '#007aff',
        color: 'white',
        border: 'none',
        boxShadow: '0 6px 18px rgba(0,0,0,0.22)',
        cursor: 'pointer',
        zIndex: '99998',
        fontSize: '22px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'transform 0.15s ease, box-shadow 0.15s ease, top 0.2s ease, left 0.2s ease, right 0.2s ease'
    });
    // Hint browser for smoother animations
    chatButton.style.willChange = 'left, top, transform';

    // Start pinned to the right-bottom (we use 'left' coords for smooth animation)
    let currentSide = 'right'; // 'left' or 'right'
    let isChatOpen = false;
    // initial top position (above bottom margin)
    let topPos = Math.max(window.innerHeight - BTN_SIZE - 20, 80);
    const initialLeft = Math.round(window.innerWidth - BTN_SIZE - getRightMargin());
    chatButton.style.top = topPos + 'px';
    chatButton.style.left = initialLeft + 'px';

    // 2. Create the chat iframe
    const chatIframe = document.createElement('iframe');
    const currentDomain = window.location.hostname;
    chatIframe.src = chrome.runtime.getURL(`chat_ui.html?domain=${encodeURIComponent(currentDomain)}`);
    Object.assign(chatIframe.style, {
        position: 'fixed',
        width: '400px',
        height: '600px',
        border: '1px solid #ccc',
        borderRadius: '12px',
        boxShadow: '0 10px 30px rgba(0,0,0,0.25)',
        display: 'none',
        zIndex: '99999',
        transition: 'opacity 0.18s ease, top 0.18s ease'
    });

    // 3. Add Font Awesome link to the page's head (if not already present)
    if (!document.querySelector('link[href*="font-awesome"]') && !document.querySelector('link[href*="fontawesome"]')) {
        const fontAwesomeLink = document.createElement('link');
        fontAwesomeLink.rel = 'stylesheet';
        fontAwesomeLink.href = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0-beta3/css/all.min.css';
        document.head.appendChild(fontAwesomeLink);
    }

    // Helper: clamp
    function clamp(v, a, b) { return Math.min(Math.max(v, a), b); }

    // Update iframe position to stay on the same side and vertically near the button
    function updateIframePosition() {
        const btnRect = chatButton.getBoundingClientRect();
        const iframeW = parseInt(chatIframe.style.width, 10) || 400;
        const iframeH = parseInt(chatIframe.style.height, 10) || 600;
        let top = Math.round(btnRect.top + btnRect.height/2 - iframeH/2);
        top = clamp(top, 8, window.innerHeight - iframeH - 8);
        chatIframe.style.top = top + 'px';

        if (currentSide === 'left') {
            // place iframe to the right of the button
            chatIframe.style.left = (getLeftMargin() + BTN_SIZE + 8) + 'px';
        } else {
            // place iframe to the left of the button
            const left = Math.round(btnRect.left - iframeW - 8);
            chatIframe.style.left = Math.max(8, left) + 'px';
        }
        chatIframe.style.right = 'auto';
    }

    // Toggle chat iframe
    function toggleChat() {
        isChatOpen = !isChatOpen;
        if (isChatOpen) {
            chatIframe.style.display = 'block';
            chatButton.innerHTML = `<i class="fa-solid fa-xmark"></i>`;
            // Run position update, then run it again on the next frame to ensure
            // any layout/transition from the button snap has settled. This fixes
            // cases where opening immediately after a drag uses stale coordinates.
            updateIframePosition();
            requestAnimationFrame(() => {
                updateIframePosition();
                chatIframe.style.opacity = '1';
            });
        } else {
            chatIframe.style.display = 'none';
            chatButton.innerHTML = `<i class="fa-solid fa-robot"></i>`;
        }
    }

    // Click (tap) toggles only when not dragging. If a snap just occurred,
    // delay opening until the snap animation completes so the iframe appears
    // next to the button's final position.
    let isDragging = false;
    let pointerId = null;
    let lastSnapTime = 0;
    let suppressClickUntil = 0; // timestamp to suppress clicks (ms)
    const SNAP_DURATION = 220; // ms (should match CSS transition)

    chatButton.addEventListener('click', (e) => {
        // If we are actively dragging, don't toggle
        if (isDragging) return;

        const now = Date.now();
        // If we're within the suppressed window, delay opening until the snap completes
        if (now < suppressClickUntil) {
            const wait = suppressClickUntil - now + 10;
            setTimeout(() => {
                if (!isChatOpen) toggleChat();
            }, wait);
            return;
        }
        const sinceSnap = now - lastSnapTime;
        if (sinceSnap > 0 && sinceSnap < SNAP_DURATION) {
            // Delay toggle until snap animation completes
            setTimeout(() => {
                // Only toggle if not already open
                if (!isChatOpen) toggleChat();
            }, SNAP_DURATION - sinceSnap + 10);
        } else {
            toggleChat();
        }
    });

    // 4. Dragging behavior using Pointer Events (unified mouse/touch)
    let startX = 0, startY = 0, origLeft = 0, origTop = 0;
    chatButton.addEventListener('pointerdown', (e) => {
        // Only handle primary button
        if (e.button && e.button !== 0) return;
        isDragging = false;
        pointerId = e.pointerId;
        chatButton.setPointerCapture(pointerId);
        startX = e.clientX;
        startY = e.clientY;
        const rect = chatButton.getBoundingClientRect();
        origLeft = rect.left;
        origTop = rect.top;
        chatButton.style.transition = 'none';
        chatButton.style.transform = 'scale(1.06) rotate(-4deg)';
        chatButton.style.boxShadow = '0 14px 36px rgba(0,0,0,0.32)';
        e.preventDefault();
    });

    chatButton.addEventListener('pointermove', (e) => {
        if (pointerId !== e.pointerId) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (!isDragging && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
            isDragging = true;
            // while dragging, hide iframe to avoid selection issues
            if (isChatOpen) chatIframe.style.opacity = '0.25';
        }
        if (!isDragging) return;

        // Move freely while dragging
        let newLeft = origLeft + dx;
        let newTop = origTop + dy;
        // Clamp to viewport
        newTop = clamp(newTop, 8, window.innerHeight - BTN_SIZE - 8);
        newLeft = clamp(newLeft, 8, window.innerWidth - BTN_SIZE - 8);
        chatButton.style.left = newLeft + 'px';
        chatButton.style.top = newTop + 'px';
        // Remove right/left snapping while dragging
        chatButton.style.right = 'auto';
    });

    chatButton.addEventListener('pointerup', (e) => {
        if (pointerId !== e.pointerId) return;
        chatButton.releasePointerCapture(pointerId);
        pointerId = null;
        chatButton.style.transition = 'transform 0.15s ease, box-shadow 0.15s ease, top 0.18s ease, left 0.18s ease, right 0.18s ease';
        chatButton.style.transform = 'none';
        chatButton.style.boxShadow = '0 6px 18px rgba(0,0,0,0.22)';

        if (!isDragging) {
            // small tap, handled by click listener
            return;
        }

        // Snap to closest side (left or right) while keeping the current vertical position
        const rect = chatButton.getBoundingClientRect();
        const centerX = rect.left + rect.width/2;
        const side = (centerX < window.innerWidth / 2) ? 'left' : 'right';
        currentSide = side;
        // compute new top and snap
        const newTop = clamp(rect.top, 8, window.innerHeight - BTN_SIZE - 8);
        chatButton.style.top = newTop + 'px';

        // Snap by setting the left coordinate to the edge position (animates smoothly)
    const targetLeft = (side === 'left') ? getLeftMargin() : Math.round(window.innerWidth - BTN_SIZE - getRightMargin());
        chatButton.style.left = targetLeft + 'px';
        // record snap time so clicks opening the chat can wait until animation completes
        lastSnapTime = Date.now();
        suppressClickUntil = Date.now() + SNAP_DURATION;

        // If chat is open, animate the iframe in sync with the button snap so it
        // stays adjacent to the button and doesn't jump to the click location.
        if (isChatOpen) {
            const iframeW = parseInt(chatIframe.style.width, 10) || 400;
            const iframeH = parseInt(chatIframe.style.height, 10) || 600;
            const targetTop = clamp(rect.top, 8, window.innerHeight - iframeH - 8);
            let targetIframeLeft;
            if (side === 'left') {
                // place iframe to the right of the button
                targetIframeLeft = getLeftMargin() + BTN_SIZE + 8;
            } else {
                // place iframe to the left of the button
                targetIframeLeft = Math.max(8, Math.round(targetLeft - iframeW - 8));
            }

            // Animate iframe to the new position in sync with button (use same duration)
            const anim = `${SNAP_DURATION}ms ease`;
            chatIframe.style.transition = `left ${anim}, top ${anim}, opacity 0.18s ease`;
            // ensure it's visible before animating
            chatIframe.style.display = 'block';
            // set final positions (they will animate)
            chatIframe.style.top = targetTop + 'px';
            chatIframe.style.left = targetIframeLeft + 'px';
            chatIframe.style.right = 'auto';
            chatIframe.style.opacity = '1';
            // after animation, reset the iframe transition to the default
            setTimeout(() => {
                chatIframe.style.transition = 'opacity 0.18s ease, top 0.18s ease';
            }, SNAP_DURATION + 10);
        }

        isDragging = false;
    });

    // Keep iframe positioned when window resizes
    window.addEventListener('resize', () => {
        // ensure button stays within bounds
        const rect = chatButton.getBoundingClientRect();
        const clampedTop = clamp(rect.top, 8, window.innerHeight - BTN_SIZE - 8);
        chatButton.style.top = clampedTop + 'px';
        // keep the button snapped to the correct side
    const leftPos = (currentSide === 'left') ? getLeftMargin() : Math.round(window.innerWidth - BTN_SIZE - getRightMargin());
    chatButton.style.left = leftPos + 'px';
        if (isChatOpen) updateIframePosition();
    });

    // 5. Add elements to the page
    document.body.appendChild(chatButton);
    document.body.appendChild(chatIframe);

    // Extract a concise page context to help the assistant answer page-specific questions
    function extractPageContext() {
        try {
            const title = document.title || '';
            const url = window.location.href;
            const metaDesc = (document.querySelector('meta[name="description"]') || {}).content || '';

            // Collect top headings (h1-h3)
            const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
                .map(h => h.innerText.trim())
                .filter(Boolean)
                .slice(0, 12);

            // Collect first visible text from body (trim and collapse white space)
            let bodyText = '';
            try {
                bodyText = document.body.innerText || document.body.textContent || '';
            } catch (e) {
                bodyText = '';
            }
            bodyText = bodyText.replace(/\s+/g, ' ').trim();

            // Keep a reasonably-sized snippet (max 8000 chars)
            const textSnippet = bodyText.slice(0, 8000);

            // Collect some prominent links (top nav / first 12 links)
            const links = Array.from(document.querySelectorAll('a[href]'))
                .map(a => ({ href: a.href, text: (a.innerText || a.getAttribute('title') || '').trim() }))
                .filter(l => l.href && !l.href.startsWith('javascript:'))
                .slice(0, 12);

            return { title, url, description: metaDesc, headings, textSnippet, links };
        } catch (e) {
            return { title: document.title || '', url: window.location.href, description: '', headings: [], textSnippet: '', links: [] };
        }
    }

    // Send the page context to the iframe when it loads and when the button is opened
    function postPageContext() {
        const ctx = extractPageContext();
        try {
            if (chatIframe && chatIframe.contentWindow) {
                chatIframe.contentWindow.postMessage({ type: 'pageContext', data: ctx }, '*');
            }
        } catch (e) {
            // ignore
        }
    }

    chatIframe.addEventListener('load', () => postPageContext());

    // Also send context when the chat is opened
    const origToggle = chatButton.addEventListener;
    // We already toggle chat inside chatButton click handler; hook into that by
    // sending context right before opening the iframe (when chatButton is clicked)
    chatButton.addEventListener('click', () => {
        // Post context slightly after the click so iframe can be ready
        setTimeout(postPageContext, 50);
    });
})();