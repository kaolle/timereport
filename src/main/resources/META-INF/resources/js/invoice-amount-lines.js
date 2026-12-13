// Editor for amount-only invoice rows. Server-side domain rules calculate the final invoice.
export function renderAmountLines(container, {vatPercent, onChange}) {
    const list = document.createElement('div');
    list.className = 'invoice-amount-list';
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'secondary-button';
    add.textContent = 'Lägg till beloppsrad';
    let sequence = 0;

    function append() {
        if (list.children.length >= 100) return;
        const card = document.createElement('div');
        card.className = 'invoice-adjustment-card';
        card.dataset.amountLine = '';
        const fields = document.createElement('div');
        fields.className = 'invoice-adjustment-fields invoice-amount-fields';
        const number = ++sequence;
        for (const [name, title, type] of [['description', 'Beskrivning', 'text'], ['amount', 'Belopp exklusive moms', 'number'], ['vat', 'Moms (%)', 'number']]) {
            const wrapper = document.createElement('div');
            wrapper.className = 'field';
            const input = document.createElement('input');
            input.id = `invoice-amount-${number}-${name}`;
            input.name = name;
            input.type = type;
            input.required = true;
            if (type === 'text') input.maxLength = 240;
            else {
                input.inputMode = 'decimal';
                input.min = name === 'amount' ? '0.01' : '0';
                input.max = name === 'amount' ? '1000000' : '100';
                input.step = '0.01';
            }
            if (name === 'vat') input.value = String(vatPercent ?? 25);
            const label = document.createElement('label');
            label.htmlFor = input.id;
            label.textContent = title;
            input.addEventListener('input', onChange);
            wrapper.append(label, input);
            fields.append(wrapper);
        }
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'text-button invoice-amount-remove';
        remove.textContent = 'Ta bort raden';
        remove.addEventListener('click', () => { card.remove(); add.disabled = false; onChange(); });
        fields.append(remove);
        card.append(fields);
        list.append(card);
        add.disabled = list.children.length >= 100;
    }
    add.addEventListener('click', () => { append(); onChange(); });
    container.append(list, add);
    append();
    return {
        lines() {
            if (!list.children.length) throw new Error('Lägg till minst en beloppsrad.');
            return [...list.children].map(card => {
                const input = name => card.querySelector(`[name="${name}"]`);
                for (const name of ['description', 'amount', 'vat']) if (!input(name).checkValidity() || !input(name).value.trim()) {
                    input(name).focus();
                    throw new Error('Ange beskrivning, positivt belopp och moms för varje rad.');
                }
                return {description: input('description').value.trim(), amount: Number(input('amount').value), vatPercent: Number(input('vat').value)};
            });
        }
    };
}
