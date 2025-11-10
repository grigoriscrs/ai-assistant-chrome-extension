document.addEventListener('DOMContentLoaded', () => {
    const input = document.getElementById('apiKey');
    const saveBtn = document.getElementById('save');
    const clearBtn = document.getElementById('clear');

    function load() {
        try {
            chrome.storage.sync.get(['apiKey'], (result) => {
                input.value = result.apiKey || '';
            });
        } catch (e) {
            // Not in extension environment
        }
    }

    saveBtn.addEventListener('click', () => {
        const val = input.value.trim();
        try {
            chrome.storage.sync.set({ apiKey: val }, () => {
                saveBtn.textContent = 'Saved';
                setTimeout(() => saveBtn.textContent = 'Save', 1200);
            });
        } catch (e) {
            alert('Unable to save (are you running inside the extension?)');
        }
    });

    clearBtn.addEventListener('click', () => {
        try {
            chrome.storage.sync.remove(['apiKey'], () => {
                input.value = '';
            });
        } catch (e) {
            input.value = '';
        }
    });

    load();
});
