import {authenticatedFetch} from './auth.js';
import {today} from './domain.js';

const $ = id => document.getElementById(id);
const money = (amount, currency) => new Intl.NumberFormat('sv-SE', {
    style: 'currency',
    currency
}).format(Number(amount));
const element = (tag, text, className) => {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    if (className) item.className = className;
    return item;
};

export function configureInvoiceDelivery({request}) {
    const dialog = $('invoice-delivery-dialog');
    let active = null;
    let working = false;
    let history = [];
    let revision = 0;

    function open({number, recipient = '', pdf = null, lastDelivery = null}) {
        if (working) return;
        active = {number, pdf, requestId: crypto.randomUUID(), lastState: lastDelivery?.state, attemptContent: null};
        const opened = active;
        $('invoice-delivery-title').textContent = `Faktura ${number} är utfärdad`;
        for (const action of ['download', 'email']) {
            $(`invoice-${action}-panel`).hidden = true;
            $(`invoice-delivery-${action}-choice`).setAttribute('aria-expanded', 'false');
        }
        $('invoice-delivery-options').disabled = true;
        $('invoice-delivery-recipient').value = recipient;
        $('invoice-delivery-recipient').disabled = false;
        $('invoice-delivery-recipient').required = true;
        for (const id of ['invoice-delivery-cc', 'invoice-delivery-bcc', 'invoice-delivery-message']) {
            $(id).value = '';
            $(id).disabled = false;
        }
        $('invoice-delivery-error').textContent = '';
        $('invoice-download-status').textContent = '';
        $('invoice-email-status').textContent = 'Hämtar standardmottagare …';
        const container = $('invoice-panel-history').hidden ? $('invoice-panel-new') : $('invoice-panel-history');
        container.append(dialog);
        dialog.hidden = false;
        $('invoice-delivery-title').focus();
        void request(`/api/invoicing/invoices/${number}/delivery-defaults`).then(defaults => {
            if (active !== opened || dialog.hidden) return;
            active.defaultsLoaded = true;
            $('invoice-delivery-cc').value = (defaults.cc || []).join(', ');
            $('invoice-delivery-bcc').value = (defaults.bcc || []).join(', ');
            $('invoice-delivery-options').disabled = working || lastDelivery?.state === 'SENDING';
            $('invoice-email-status').textContent = lastDelivery ? deliveryMessage(lastDelivery) : '';
        }).catch(() => {
            if (active === opened && !dialog.hidden) $('invoice-email-status').textContent = 'Standardmottagarna kunde inte hämtas. Stäng leveransalternativen och försök igen för att skicka mejl. Du kan fortfarande ladda ner PDF:en.';
        });
    }

    function deliveryMessage(delivery) {
        if (delivery.state === 'SENT') return `Mejlet har lämnats till e-postservern för ${delivery.recipient}.`;
        if (delivery.state === 'FAILED') return 'Mejlet kunde inte skickas efter flera försök. Kontrollera leveransen innan du försöker igen.';
        return `Mejlet till ${delivery.recipient} ligger i utkön och skickas automatiskt när mejltjänsten svarar.`;
    }

    async function download() {
        let pdf = active.pdf;
        if (!pdf) {
            const response = await authenticatedFetch(`/api/invoicing/invoices/${active.number}/pdf`, {
                cache: 'no-store',
                timeoutMs: 30000
            });
            if (!response.ok) throw new Error('PDF-filen kunde inte hämtas. Försök igen.');
            pdf = await response.blob();
        }
        const url = URL.createObjectURL(pdf);
        const link = element('a');
        link.href = url;
        link.download = `Faktura-${active.number}.pdf`;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    for (const action of ['download', 'email']) {
        $(`invoice-delivery-${action}-choice`).addEventListener('click', () => {
            const panel = $(`invoice-${action}-panel`);
            panel.hidden = !panel.hidden;
            $(`invoice-delivery-${action}-choice`).setAttribute('aria-expanded', String(!panel.hidden));
        });
    }
    $('invoice-delivery-close').addEventListener('click', () => {
        if (working) return;
        dialog.hidden = true;
        active = null;
    });
    function setWorking(value) {
        working = value;
        $('invoice-delivery-close').disabled = value;
        $('invoice-delivery-download').disabled = value;
        $('invoice-delivery-options').disabled = value || !active?.defaultsLoaded || active?.lastState === 'SENDING';
    }
    $('invoice-delivery-download').addEventListener('click', async () => {
        if (working || !active) return;
        if (!navigator.onLine && !active.pdf) {
            $('invoice-download-status').textContent = 'Anslut till nätet för att hämta fakturan.';
            return;
        }
        setWorking(true);
        try {
            await download();
            $('invoice-download-status').textContent = 'PDF-filen har skickats till webbläsarens nedladdningar.';
        } catch (error) {
            $('invoice-download-status').textContent = error.message;
        } finally {
            setWorking(false);
        }
    });
    $('invoice-delivery-form').addEventListener('submit', async event => {
        event.preventDefault();
        if (working || !active?.defaultsLoaded || active.lastState === 'SENDING') return;
        $('invoice-delivery-error').textContent = '';
        if (!navigator.onLine) {
            $('invoice-delivery-error').textContent = 'Anslut till nätet för att skicka fakturan.';
            return;
        }
        setWorking(true);
        try {
            const recipient = $('invoice-delivery-recipient').value.trim();
            const addresses = id => $(id).value.split(',').map(value => value.trim()).filter(Boolean);
            const cc = addresses('invoice-delivery-cc');
            const bcc = addresses('invoice-delivery-bcc');
            const message = $('invoice-delivery-message').value.trim();
            const content = JSON.stringify({recipient, cc, bcc, message});
            if (active.lastState && active.lastState !== 'SENDING') {
                const message = active.lastState === 'SENT' ? 'Fakturan har redan lämnats till e-postservern. Vill du skicka ett nytt mejl?'
                    : 'Ett tidigare utskick saknar bekräftelse och kan ha kommit fram. Vill du göra ett nytt utskicksförsök?';
                if (!window.confirm(message)) return;
                active.requestId = crypto.randomUUID();
                active.lastState = null;
            } else if (active.attemptContent && active.attemptContent !== content) {
                if (!window.confirm('Mottagarna eller meddelandet har ändrats och ett tidigare utskick kan ha kommit fram. Vill du göra ett nytt utskick?')) return;
                active.requestId = crypto.randomUUID();
            }
            active.attemptContent = content;
            $('invoice-email-status').textContent = 'Lägger mejlet i utkön …';
            const result = await request(`/api/invoicing/invoices/${active.number}/email`, 'POST', {
                recipient,
                cc,
                bcc,
                message,
                requestId: active.requestId
            }, 60000);
            active.lastState = result.state;
            $('invoice-email-status').textContent = deliveryMessage(result);
            await refresh();
        } catch (error) {
            // Retain the request ID: retrying after a lost response must not send twice.
            $('invoice-email-status').textContent = `${error.message} Samma utskicksförsök används om du försöker igen.`;
        } finally {
            setWorking(false);
        }
    });

    async function changeStatus(invoice, field, checkbox) {
        revision++;
        const original = invoice.status[field];
        checkbox.disabled = true;
        const values = {
            sent: invoice.status.sent,
            paid: invoice.status.paid,
            expectedVersion: invoice.status.version,
            [field]: checkbox.checked
        };
        try {
            invoice.status = await request(`/api/invoicing/invoices/${invoice.invoiceNumber}/status`, 'PUT', values);
            render();
            $('invoice-history-status').textContent = `Status för faktura ${invoice.invoiceNumber} är sparad.`;
        } catch (error) {
            checkbox.checked = original;
            await refresh();
            $('invoice-history-status').textContent = error.message;
        } finally {
            checkbox.disabled = false;
        }
    }

    function render() {
        const list = $('invoice-history-list');
        list.replaceChildren();
        if (!history.length) {
            list.append(element('p', 'Inga fakturor är utfärdade ännu.', 'field-help'));
            return;
        }
        const groups = [
            ['Förfallna', invoice => !invoice.status.paid && invoice.dueDate < today()],
            ['Obetalda', invoice => !invoice.status.paid && invoice.dueDate >= today()],
            ['Betalda', invoice => invoice.status.paid]
        ];
        for (const [name, matches] of groups) {
            const invoices = history.filter(matches);
            if (!invoices.length) continue;
            const section = element('section', undefined, 'invoice-history-group');
            section.append(element('h4', name));
            const totals = new Map();
            for (const invoice of invoices) {
                const sum = totals.get(invoice.currencyCode) || {total: 0, vat: 0};
                sum.total += Math.round(Number(invoice.totalAmount) * 100);
                sum.vat += Math.round(Number(invoice.vatAmount) * 100);
                totals.set(invoice.currencyCode, sum);
            }
            for (const [currency, sum] of totals) section.append(element('p', `${money(sum.total / 100, currency)} · varav moms ${money(sum.vat / 100, currency)}`, 'invoice-history-total'));
            const table = element('table', undefined, 'invoice-history-table');
            const head = element('thead');
            const headings = element('tr');
            for (const title of ['Nr', 'Kund', 'Summa', 'Förfaller', 'Betald', 'Skickad', 'Faktura']) {
                const cell = element('th', title);
                cell.scope = 'col';
                headings.append(cell);
            }
            head.append(headings);
            table.append(head);
            const body = element('tbody');
            for (const invoice of invoices) {
                const row = element('tr');
                row.dataset.invoiceNumber = invoice.invoiceNumber;
                const cell = (label, value) => {
                    const td = element('td', value);
                    td.dataset.label = label;
                    row.append(td);
                    return td;
                };
                cell('Nr', String(invoice.invoiceNumber));
                const customer = cell('Kund', invoice.customerName);
                customer.append(element('small', invoice.month));
                cell('Summa', money(invoice.totalAmount, invoice.currencyCode));
                cell('Förfaller', invoice.dueDate);
                for (const [field, label] of [['paid', 'Betald'], ['sent', 'Skickad']]) {
                    const input = element('input');
                    input.type = 'checkbox';
                    input.checked = invoice.status[field];
                    input.setAttribute('aria-label', `${label} faktura ${invoice.invoiceNumber}`);
                    input.title = field === 'sent' ? 'Markera även fakturor som skickats på annat sätt.' : 'Markera när betalningen har kommit in.';
                    input.addEventListener('change', () => void changeStatus(invoice, field, input));
                    cell(label).append(input);
                }
                const deliver = element('button', 'Leverera', 'secondary-button');
                deliver.type = 'button';
                deliver.setAttribute('aria-label', `Leverera faktura ${invoice.invoiceNumber}`);
                deliver.addEventListener('click', () => open({
                    number: invoice.invoiceNumber,
                    recipient: invoice.invoiceEmail,
                    lastDelivery: invoice.lastDelivery
                }));
                cell('Faktura').append(deliver);
                if (invoice.lastDelivery) {
                    const message = element('small', deliveryMessage(invoice.lastDelivery), 'invoice-last-delivery');
                    customer.append(message);
                }
                body.append(row);
            }
            table.append(body);
            section.append(table);
            list.append(section);
        }
    }

    async function refresh() {
        if (!navigator.onLine) {
            $('invoice-history-status').textContent = 'Anslut till nätet för att hämta utfärdade fakturor.';
            return;
        }
        const current = ++revision;
        $('invoice-history-status').textContent = 'Hämtar fakturor …';
        try {
            const invoices = await request('/api/invoicing/invoices');
            if (current !== revision) return;
            history = invoices;
            render();
            $('invoice-history-status').textContent = 'Fakturorna är hämtade. Skickad och Betald kan även markeras manuellt.';
        } catch (error) {
            if (current === revision) $('invoice-history-status').textContent = error.message;
        }
    }

    $('invoice-history-refresh').addEventListener('click', () => void refresh());
    return {open, refresh};
}
