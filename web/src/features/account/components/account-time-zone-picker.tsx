import { Search } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTrigger } from '@/components/ui/dialog';
import { applicationDisplayTimeZone } from '@/lib/display-time-zone';
import { parseDisplayTimeZone } from '@/lib/time-zone';
import type { Locale } from '@/locales';
import { accountLayoutCopy } from '@/locales/account';

const common = ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura', 'UTC'];
const zones = [...new Set([...common, ...Intl.supportedValuesOf('timeZone')])];

function city(timeZone: string) {
  const name = timeZone.split('/').at(-1) ?? timeZone;
  return name.replaceAll('_', ' ');
}

export function AccountTimeZonePicker({ locale, value, onChange, disabled }: {
  locale: Locale; value: string; onChange: (timeZone: string) => void; disabled: boolean;
}) {
  const t = accountLayoutCopy[locale];
  const applicationZone = applicationDisplayTimeZone();
  const displayedZone = value || `${t.defaultZone} (${applicationZone})`;
  const description = useId();
  const group = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(value);
  const search = query.trim().toLowerCase();
  const typed = /^[a-zA-Z]/.test(search) ? parseDisplayTimeZone(search) : undefined;
  const matching = zones.filter((zone) => `${zone} ${city(zone)}`.toLowerCase().includes(search));
  const options = search
    ? [...new Set([...matching, ...(typed ? [typed] : [])])].slice(0, 30)
    : ['', ...new Set([...(value ? [value] : []), ...zones.slice(0, 29)])];

  return <Dialog open={open} onOpenChange={(next) => {
    if (next) { setQuery(''); setSelected(value); }
    setOpen(next);
  }}>
    <DialogTrigger asChild><Button variant="secondary" disabled={disabled} aria-label={`${t.timezone}: ${displayedZone}`}>
      {displayedZone}</Button></DialogTrigger>
    <DialogContent className="account-zone-dialog" aria-describedby={description}>
      <DialogHeader title={t.chooseZone} closeLabel={t.close} />
      <div className="account-dialog-body account-zone-body">
        <DialogDescription id={description}>{t.zoneHint}</DialogDescription>
        <label className="account-zone-search ui-field">
          <span className="sr-only">{t.zoneSearch}</span><Search size={16} aria-hidden="true" />
          <input className="ui-input" type="search" placeholder={t.zoneSearch} value={query}
            onChange={(event) => setQuery(event.target.value)} />
        </label>
        <fieldset className="account-zone-options" aria-label={t.chooseZone}>
          {options.map((timeZone) => <label key={timeZone} className="account-row">
            <input type="radio" name={group} checked={selected === timeZone} onChange={() => setSelected(timeZone)} />
            <span className="account-row-copy"><strong>{timeZone ? city(timeZone) : t.defaultZone}</strong>
              <small>{timeZone || applicationZone}</small></span>
          </label>)}
          {!options.length && <p className="ui-muted pt-2 text-sm" role="status">{t.noZones}</p>}
        </fieldset>
        <div className="account-dialog-footer">
          <Button variant="secondary" onClick={() => setOpen(false)}>{t.cancel}</Button>
          <Button disabled={disabled} onClick={() => { onChange(selected); setOpen(false); }}>{t.useZone}</Button>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
