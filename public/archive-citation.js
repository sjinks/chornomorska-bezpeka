// The citation remains selectable and readable when scripting is unavailable.
const button = document.getElementById('copy-citation');
const citation = document.getElementById('citation');
const status = document.getElementById('copy-status');

if (button && citation && status && navigator.clipboard) {
    button.hidden = false;
    button.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(citation.textContent.trim());
            status.textContent = 'Скопійовано.';
        } catch {
            status.textContent = 'Не вдалося скопіювати автоматично. Виділіть текст посилання та скопіюйте його.';
        }
    });
}
