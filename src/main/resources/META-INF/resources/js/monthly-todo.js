import {today, validDate} from './domain.js';
import {configureTodoSync} from './monthly-todo-sync.js';

const MIN_ROWS = 2;
const MONTH_BUFFER = 3;
const SCROLL_EDGE = 64;
const monthFormat = new Intl.DateTimeFormat('sv-SE', {month: 'long', year: 'numeric', timeZone: 'UTC'});

function shiftMonth(value, steps) {
    const date = new Date(`${value}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + steps);
    const year = date.getUTCFullYear();
    return year >= 1 && year <= 9999 ? date.toISOString().slice(0, 7) : null;
}

export function configureMonthlyTodo(accountId) {
    const picker = document.getElementById('todo-month');
    const scroll = document.getElementById('todo-scroll');
    const list = document.getElementById('todo-list');
    const error = document.getElementById('todo-error');
    const status = document.getElementById('todo-status');
    const groups = new Map();
    const measure = document.createElement('canvas').getContext('2d');
    const resize = new ResizeObserver(changes => changes.forEach(({target}) => updateFullText(target)));
    let month = today().slice(0, 7);
    let nearbyMonths = new Set();
    picker.value = month;
    const sync = configureTodoSync(accountId, {
        canRefresh(value) {
            const group = groups.get(value);
            return group && nearbyMonths.has(value) && !list.closest('[data-view-panel]').hidden
                && !group.rows.contains(document.activeElement) && error.hidden;
        },
        onChange(value, changed) {
            const group = groups.get(value);
            if (!group) return;
            const active = document.activeElement;
            const oldId = group.rows.contains(active) ? active.closest('.todo-row')?.dataset.todoId : null;
            const selection = active?.classList.contains('todo-text') ? [active.selectionStart, active.selectionEnd] : null;
            preserveScroll(() => renderRows(group));
            if (!oldId) return;
            const focusId = oldId === changed?.previousId ? changed.currentId : oldId;
            const row = Array.from(group.rows.children).find(item => item.dataset.todoId === focusId);
            const input = row?.querySelector('.todo-text');
            input?.focus({preventScroll: true});
            if (selection) input?.setSelectionRange(...selection);
        },
        onStatus(message) {
            if (status.textContent !== message) status.textContent = message;
        },
        onConflict(value, message) {
            const notice = groups.get(value)?.notice;
            if (!notice) return;
            notice.textContent = message;
            notice.hidden = false;
        }
    });

    function showError(message) {
        error.textContent = message;
        error.hidden = !message;
    }

    function save(value, item) {
        try {
            sync.save(value, item);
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
        const wrapper = input.parentElement;
        const button = wrapper.querySelector('.todo-more');
        const fullText = button.closest('.todo-row').querySelector('.todo-full-text');
        // Use the unadorned field width so showing the button doesn't affect this check.
        const font = getComputedStyle(input);
        const available = input.clientWidth - 2 * parseFloat(font.paddingLeft);
        if (measure) measure.font = `${font.fontWeight} ${font.fontSize} ${font.fontFamily}`;
        const textWidth = measure ? measure.measureText(input.value).width : Math.max(0, available);
        const clipped = measure ? textWidth > available : Boolean(input.value);
        wrapper.style.setProperty('--todo-marker-width', input.value.trim() ? `${Math.ceil(textWidth) + 8}px` : '0px');
        button.hidden = !input.value.trim() || !clipped;
        fullText.textContent = input.value;
        if (button.hidden) showFullText(button, false);
    }

    function updateLabels(rows) {
        Array.from(rows.children).forEach((row, index) => {
            const number = index + 1;
            const text = row.querySelector('.todo-text');
            text.setAttribute('aria-label', `Uppgift ${number}`);
            text.enterKeyHint = row.nextElementSibling ? 'next' : 'enter';
            row.querySelector('input[type="checkbox"]').setAttribute('aria-label', `Klar, uppgift ${number}`);
            row.querySelector('.todo-more').setAttribute('aria-label', `Visa hela texten för uppgift ${number}`);
            row.querySelector('.todo-remove').setAttribute('aria-label', `Ta bort uppgift ${number}`);
        });
    }

    function addRow(group, item = {id: crypto.randomUUID(), position: group.nextPosition++, text: '', done: false}) {
        const {rows, value} = group;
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

        const saveRow = () => save(value, {...item, text: text.value, done: check.checked});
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
                const added = addRow(group);
                updateLabels(rows);
                added.focus();
            }
        });
        remove.addEventListener('click', () => {
            if (!save(value, {...item, text: ''})) return;
            const adjacent = row.nextElementSibling || row.previousElementSibling;
            resize.unobserve(text);
            row.remove();
            while (rows.children.length < MIN_ROWS) addRow(group);
            updateLabels(rows);
            (adjacent || rows.firstElementChild).querySelector('.todo-text').focus();
        });
        updateControls();
        row.append(checkLabel, textWrap, remove, fullText);
        rows.append(row);
        resize.observe(text);
        return text;
    }

    function renderRows(group) {
        const {rows, value} = group;
        try {
            const items = sync.tasks(value);
            group.nextPosition = (items.at(-1)?.position ?? -1) + 1;
            rows.querySelectorAll('.todo-text').forEach(input => resize.unobserve(input));
            rows.replaceChildren();
            items.forEach(item => addRow(group, item));
            while (rows.children.length < MIN_ROWS) addRow(group);
            updateLabels(rows);
        } catch {
            showError('Uppgifterna kunde inte läsas på den här enheten.');
        }
    }

    function addMonth(value, prepend = false) {
        const section = document.createElement('section');
        section.className = 'todo-month-group';
        section.dataset.todoMonth = value;
        const heading = document.createElement('h3');
        heading.id = `todo-heading-${value}`;
        heading.textContent = monthFormat.format(new Date(`${value}-01T00:00:00Z`));
        section.setAttribute('aria-labelledby', heading.id);
        const rows = document.createElement('ul');
        rows.className = 'todo-list';
        const notice = document.createElement('p');
        notice.className = 'field-help';
        notice.setAttribute('role', 'status');
        notice.hidden = true;
        section.append(heading, rows, notice);
        if (prepend) list.prepend(section);
        else list.append(section);
        const group = {value, section, heading, rows, notice, nextPosition: 0};
        groups.set(value, group);
        renderRows(group);
    }

    function preserveScroll(update) {
        const top = scroll.getBoundingClientRect().top + scroll.clientTop;
        const anchor = Array.from(list.children).find(section => section.getBoundingClientRect().bottom > top);
        const anchorTop = anchor?.getBoundingClientRect().top;
        update();
        if (anchor?.isConnected) scroll.scrollTop += anchor.getBoundingClientRect().top - anchorTop;
    }

    function refreshMonths(announce = false) {
        const viewport = scroll.getBoundingClientRect();
        const nearby = Array.from(list.children).filter(section => {
            const bounds = section.getBoundingClientRect();
            return bounds.top < viewport.bottom + 160 && bounds.bottom > viewport.top - 160;
        }).map(section => section.dataset.todoMonth);
        if (!announce && nearby.length === nearbyMonths.size && nearby.every(value => nearbyMonths.has(value))) return;
        nearbyMonths = new Set(nearby);
        sync.open(nearby, {announce});
    }

    function selectMonth(value, jump = false) {
        const newRange = !groups.has(value);
        if (newRange) {
            resize.disconnect();
            list.replaceChildren();
            groups.clear();
            addMonth(value);
        }
        for (let step = 1; step <= MONTH_BUFFER; step++) {
            const previous = shiftMonth(value, -step);
            const next = shiftMonth(value, step);
            if (previous && !groups.has(previous)) addMonth(previous, true);
            if (next && !groups.has(next)) addMonth(next);
        }
        month = value;
        picker.value = value;
        for (const group of groups.values()) {
            const selected = group.value === value;
            group.section.toggleAttribute('data-selected', selected);
            if (selected) group.heading.setAttribute('aria-current', 'date');
            else group.heading.removeAttribute('aria-current');
        }
        if (jump || newRange) {
            const sectionTop = groups.get(value).section.getBoundingClientRect().top;
            const scrollTop = scroll.getBoundingClientRect().top + scroll.clientTop;
            scroll.scrollTop += sectionTop - scrollTop - 12;
        }
        refreshMonths(true);
    }

    function extend(direction) {
        const edge = direction < 0 ? list.firstElementChild : list.lastElementChild;
        const start = edge.dataset.todoMonth;
        for (let step = 1; step <= MONTH_BUFFER; step++) {
            const value = shiftMonth(start, direction * step);
            if (!value) break;
            addMonth(value, direction < 0);
        }
    }

    picker.addEventListener('change', () => {
        if (validDate(`${picker.value}-01`) && shiftMonth(picker.value, 0)) selectMonth(picker.value, true);
        else picker.value = month;
    });
    scroll.addEventListener('scroll', () => {
        if (!list.firstElementChild || !scroll.clientHeight) return;
        if (scroll.scrollTop < SCROLL_EDGE) {
            const top = scroll.scrollTop;
            const height = scroll.scrollHeight;
            extend(-1);
            scroll.scrollTop = top + scroll.scrollHeight - height;
        }
        if (scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop < SCROLL_EDGE) extend(1);
        refreshMonths();
    }, {passive: true});
    document.addEventListener('click', event => {
        if (!event.target.closest('.todo-more, .todo-full-text')) closeFullText();
    });
    list.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        const closed = closeFullText();
        if (closed) closed.focus();
    });
    return {
        open() {
            if (error.hidden) preserveScroll(() => groups.forEach(renderRows));
            selectMonth(month);
        }
    };
}
