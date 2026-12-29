// The host supplies a POSIX clock and an IANA offset. JANUS owns both dates.
import {bundledCalendar, splitUnixMilliseconds} from './deps/aml/janus/calendar_browser.mjs';

const pad = n => String(n).padStart(2, '0');
export async function makeClock(zone = Intl.DateTimeFormat().resolvedOptions().timeZone,
                                now = Date.now) {
  const calendar = await bundledCalendar();
  const local = new Intl.DateTimeFormat('en-US', {timeZone:zone, timeZoneName:'longOffset'});
  return async () => {
    const ms = now();
    const name = local.formatToParts(ms).find(item => item.type === 'timeZoneName').value;
    const parts = /^GMT(?:([+-])(\d\d):(\d\d))?$/.exec(name);
    if (!parts) throw Error('Unsupported UTC offset ' + name);
    const offset = name === 'GMT' ? 0 :
      (parts[1] === '-' ? -1 : 1) * (+parts[2]*60 + +parts[3]);
    const {unixDay, second, millisecond} = splitUnixMilliseconds(ms);
    const instant = await calendar.instant(unixDay, second, millisecond);
    const date = await calendar.local(unixDay, second, offset, -1);
    if (!date || !instant) throw Error('Instant outside JANUS.CALENDAR range');
    return {zone, instant, date};
  };
}

export function describe({zone, date:d}) {
  const s = d.local_second;
  const time = [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(pad).join(':');
  const day = [d.gregorian_year,pad(d.gregorian_month),pad(d.gregorian_day)].join('-');
  const hebrew = [d.hebrew_year,pad(d.hebrew_month),pad(d.hebrew_day)].join('-');
  return day+' '+time+' ('+zone+') · Hebrew '+hebrew+' · '+d.day_policy;
}
