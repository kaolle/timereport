import {today, validDate} from './domain.js';
import {configureTodoSync} from './monthly-todo-sync.js';

const MIN_ROWS = 2;

export function configureMonthlyTodo(accountId) {
    const picker = document.getElementById('todo-month');
    const list = document.getElementById('todo-list');
    const error = document.getElementById('todo-error');
    const status = document.getElementById('todo-status');
    const notice = document.getElementById('todo-conflict');
    const measure = document.createElement('canvas').getContext('2d');
    const resize = new ResizeObserver(changes => changes.forEach(({target}) => updateFullText(target)));
    let month = today().slice(0, 7);
    let nextPosition = 0;
    picker.value = month;
    const sync = configureTodoSync(accountId, {
        canRefresh: value => value === month && !list.closest('[data-view-panel]').hidden
            && !list.contains(document.activeElement) && error.hidden,
        onChange(value, changed) {
            if (value !== month) return;
            const active = document.activeElement;
            const oldId = active.closest('.todo-row')?.dataset.todoId;
            const selection = active.classList.contains('todo-text') ? [active.selectionStart, active.selectionEnd] : null;
            render();
            if (!oldId) return;
            const focusId = oldId === changed?.previousId ? changed.currentId : oldId;
            const row = Array.from(list.children).find(item => item.dataset.todoId === focusId);
            const input = row?.querySelector('.todo-text');
            input?.focus();
            if (selection) input?.setSelectionRange(...selection);
        },
        onStatus(message) {
            if (status.textContent !== message) status.textContent = message;
        },
        onConflict(value, message) {
            if (value !== month) return;
            notice.textContent = message;
            notice.hidden = false;
        }
    });

    function showError(message) {
        error.textContent = message;
        error.hidden = !message;
    }

    function save(item) {
        try {
            sync.save(month, item);
            showError('');
            return true;
        } catch {
            showError('Uppgiften kunde inte sparas på den här enheten. Försök igen.');
            return false;
        }
    }

    function showFullText(button, show) {
        button.closest('.todo-row').querySelector('.todo-full-text').hidden = !show;
        button.setAttribute('aria-expanded', String(show));
    }

    function closeFullText() {
        const open = list.querySelector('.todo-more[aria-expanded="true"]');
        if (open) showFullText(open, false);
        return open;
    }

    function updateFullText(input) {
        const button = input.parentElement.querySelector('.todo-more');
        const fullText = button.closest('.todo-row').querySelector('.todo-full-text');
        // Use the unadorned field width so showing the button doesn't affect this check.
        const font = getComputedStyle(input);
        const available = input.clientWidth - 2 * parseFloat(font.paddingLeft);
        if (measure) measure.font = `${font.fontWeight} ${font.fontSize} ${font.fontFamily}`;
        const clipped = measure ? measure.measureText(input.value).width > available : Boolean(input.value);
        button.hidden = !input.value.trim() || !clipped;
        fullText.textContent = input.value;
        if (button.hidden) showFullText(button, false);
    }

    function updateLabels() {
        Array.from(list.children).forEach((row, index) => {
            const number = index + 1;
            const text = row.querySelector('.todo-text');
            text.setAttribute('aria-label', `Uppgift ${number}`);
            text.enterKeyHint = row.nextElementSibling ? 'next' : 'enter';
            row.querySelector('input[type="checkbox"]').setAttribute('aria-label', `Klar, uppgift ${number}`);
            row.querySelector('.todo-more').setAttribute('aria-label', `Visa hela texten för uppgift ${number}`);
            row.querySelector('.todo-remove').setAttribute('aria-label', `Ta bort uppgift ${number}`);
        });
    }

    function addRow(item = {id: crypto.randomUUID(), position: nextPosition++, text: '', done: false}) {
        const row = document.createElement('li');
        row.className = 'todo-row';
        row.dataset.todoId = item.id;
        const checkLabel = document.createElement('label');
        checkLabel.className = 'todo-check';
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.checked = item.done;
        checkLabel.append(check);
        const text = document.createElement('input');
        text.type = 'text';
        text.className = 'todo-text';
        text.placeholder = 'Skriv en uppgift';
        text.maxLength = 240;
        text.value = item.text;
        const textWrap = document.createElement('div');
        textWrap.className = 'todo-text-wrap';
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'todo-more';
        more.textContent = '…';
        more.hidden = true;
        const fullText = document.createElement('p');
        fullText.id = `todo-full-text-${item.id}`;
        fullText.className = 'todo-full-text';
        fullText.hidden = true;
        more.setAttribute('aria-controls', fullText.id);
        more.setAttribute('aria-expanded', 'false');
        more.addEventListener('click', () => {
            if (closeFullText() !== more) showFullText(more, true);
        });
        textWrap.append(text, more);
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'todo-remove';
        remove.textContent = '×';

        function updateControls() {
            const empty = !text.value.trim();
            check.disabled = empty;
            if (empty) check.checked = false;
            remove.hidden = empty;
        }

        const saveRow = () => save({...item, text: text.value, done: check.checked});
        check.addEventListener('change', () => {
            if (!saveRow()) check.checked = !check.checked;
        });
        text.addEventListener('input', () => {
            updateControls();
            updateFullText(text);
            saveRow();
        });
        text.addEventListener('keydown', event => {
            if (event.key !== 'Enter' || event.isComposing) return;
            event.preventDefault();
            const next = row.nextElementSibling?.querySelector('.todo-text');
            if (next) next.focus();
            else if (text.value.trim()) {
                const added = addRow();
                updateLabels();
                added.focus();
            }
        });
        remove.addEventListener('click', () => {
            if (!save({...item, text: ''})) return;
            const adjacent = row.nextElementSibling || row.previousElementSibling;
            resize.unobserve(text);
            row.remove();
            while (list.children.length < MIN_ROWS) addRow();
            updateLabels();
            (adjacent || list.firstElementChild).querySelector('.todo-text').focus();
        });
        updateControls();
        row.append(checkLabel, textWrap, remove, fullText);
        list.append(row);
        resize.observe(text);
        return text;
    }

    function render() {
        try {
            const items = sync.tasks(month);
            nextPosition = (items.at(-1)?.position ?? -1) + 1;
            resize.disconnect();
            list.replaceChildren();
            items.forEach(item => addRow(item));
            while (list.children.length < MIN_ROWS) addRow();
            updateLabels();
            showError('');
        } catch {
            showError('Uppgifterna kunde inte läsas på den här enheten.');
        }
    }

    function open(value = month) {
        if (month !== value) notice.hidden = true;
        month = value;
        picker.value = month;
        render();
        sync.open(month);
    }

    picker.addEventListener('change', () => {
        if (validDate(`${picker.value}-01`)) open(picker.value);
        else picker.value = month;
    });
    document.addEventListener('click', event => {
        if (!event.target.closest('.todo-more, .todo-full-text')) closeFullText();
    });
    list.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        const closed = closeFullText();
        if (closed) closed.focus();
    });
    return {open: () => { if (error.hidden) open(); }};
}
