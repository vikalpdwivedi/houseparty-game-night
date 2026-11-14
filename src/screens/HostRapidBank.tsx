import { useRef, useState } from 'react';
import { parseRapidSheet, rapidItems, saveRapidBank, type RapidItem } from '../game';
import { useRun } from './hostShared';

/** Upload (or paste) the Rapid Fire questions and answers. Replaces the whole list. */
export function RapidBank({ sid, roundId, bank }: { sid: string; roundId: string; bank: Record<string, unknown> }) {
  const { busy, err, run } = useRun();
  const saved = rapidItems(bank, roundId);
  const [text, setText] = useState(''), [preview, setPreview] = useState<RapidItem[] | null>(null), [problem, setProblem] = useState<string | null>(null), [done, setDone] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const read = (source: string) => { setDone(null); try { setPreview(parseRapidSheet(source)); setProblem(null); } catch (e) { setPreview(null); setProblem((e as Error).message); } };
  const pick = async (f?: File) => {
    if (!f) return;
    if (/\.xlsx?$/i.test(f.name)) { setPreview(null); return setProblem('Please save the sheet as CSV first (Google Sheets: File → Download → CSV), or just copy the two columns and paste them below.'); }
    const source = await f.text(); setText(source); read(source);
  };
  const list = (items: RapidItem[]) => <ol className="bank-list">{items.map((x, i) => <li key={i}><b>{i + 1}</b><span>{x.q}</span><span>{x.a}</span></li>)}</ol>;
  return (<>
    <p className="hint">Rapid Fire questions and answers go here. Teams see only the current question on the TV; the answer stays on Sejal’s screen. Both teams share one list — the second team carries on where the first stopped.</p>
    {err && <p className="err">⚠ {err}</p>}{done && <p className="saved" role="status">{done}</p>}
    <div className="field"><span>Upload a spreadsheet <small>(CSV · column 1 = question, column 2 = answer)</small></span>
      <input ref={file} type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" hidden onChange={e => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      <div className="row"><button type="button" onClick={() => file.current?.click()}>📄 Choose a CSV file</button></div>
      <small>Or copy the two columns from Google Sheets / Excel and paste them here:</small>
      <textarea className="name-input" rows={5} value={text} placeholder={'Capital of France?\tParis\nHow many legs does a spider have?\t8'} onChange={e => { setText(e.target.value); if (e.target.value.trim()) read(e.target.value); else { setPreview(null); setProblem(null); } }} /></div>
    {problem && <p className="err" role="alert">⚠ {problem}</p>}
    {preview && <><h4>Ready to save: {preview.length} questions</h4>{list(preview.slice(0, 8))}{preview.length > 8 && <small>…and {preview.length - 8} more</small>}
      <div className="row"><button className="big go" disabled={busy} onClick={() => run(async () => { await saveRapidBank(sid, roundId, preview); setDone(`Saved ${preview.length} questions ✔${saved.length ? ' (replaced the old list)' : ''}`); setPreview(null); setText(''); })}>{busy ? 'Saving…' : saved.length ? `Replace the ${saved.length} saved questions` : `Save ${preview.length} questions`}</button></div></>}
    <h4>Saved questions: {saved.length}</h4>
    {saved.length ? <>{list(saved)}<button className="link danger" disabled={busy} onClick={() => confirm('Delete all Rapid Fire questions?') && run(() => saveRapidBank(sid, roundId, []))}>Delete all saved questions</button></> : <p className="empty">None yet. Without a list, Sejal can still read questions aloud and just tap ✓ / ✗.</p>}
  </>);
}
