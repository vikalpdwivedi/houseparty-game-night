import { useEffect, useState } from 'react';
import { deleteQuestion, mergeColumnNames, saveJeopardyColumns, saveQuestion, savedColumnNames, type PrivateQuestion } from '../game';
import { PicturePicker } from './HostEditor';
import { useRun } from './hostShared';

const POINTS = [100, 200, 300, 400], COLS = 5;
const STARTERS = ['Fun with Flags', 'Meme References', 'Guess the Character', 'Guess the Cartoon', ''];
const KINDS = [['text', '✏️ Text'], ['image', '🖼 Picture'], ['hints', '💡 4 clues']] as const;
type Kind = NonNullable<PrivateQuestion['kind']>;
/** Sensible starting type for a category name; Sejal can change it per tile. */
const defaultKind = (cat: string): Kind => /charact|who am/i.test(cat) ? 'hints' : /flag|meme|cartoon|logo|picture|image/i.test(cat) ? 'image' : 'text';
const tileId = (roundId: string, col: number, points: number) => `jq-${col}-${points}-${roundId}`;
const short = (t: string, n = 28) => (t.length > n ? t.slice(0, n - 1) + '…' : t);

/** 5 × 4 grid editor: name the five columns, then tap any tile to write its question. */
export function JeopardyEditor({ sid, roundId, bank }: { sid: string; roundId: string; bank: Record<string, PrivateQuestion> }) {
  const { busy, err, run } = useRun();
  const mine = Object.values(bank).filter(x => x.roundId === roundId);
  const at = (col: number, points: number) => bank[tileId(roundId, col, points)];
  const stored = savedColumnNames(bank, roundId);
  const savedNames = Array.from({ length: COLS }, (_, c) => mine.find(x => x.col === c)?.category ?? stored[c]);
  const [names, setNames] = useState<string[]>(savedNames);
  const savedKey = savedNames.join('|');
  useEffect(() => { setNames(prev => mergeColumnNames(savedNames, prev)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [savedKey, roundId]);
  const persist = (next: string[]) => saveJeopardyColumns(sid, roundId, next);
  const [cell, setCell] = useState<{ col: number; points: number } | null>(null);
  const [draft, setDraft] = useState<PrivateQuestion | null>(null);
  const [problem, setProblem] = useState<string | null>(null), [saved, setSaved] = useState<string | null>(null);
  const flash = (msg: string) => { setSaved(msg); setTimeout(() => setSaved(null), 2500); };

  const open = (col: number, points: number) => {
    const name = names[col].trim();
    if (!name) { setProblem(`Name column ${col + 1} first (type its category above the grid).`); return; }
    setProblem(null); setCell({ col, points });
    setDraft(at(col, points) ?? { id: tileId(roundId, col, points), roundId, category: name, col, basePoints: points, prompt: defaultKind(name) === 'hints' ? 'Who am I?' : '', answer: '', kind: defaultKind(name), hints: ['', '', '', ''] });
  };
  const rename = (col: number) => {
    const name = names[col].trim();
    if (name === savedNames[col]) return;
    const inCol = mine.filter(x => x.col === col);
    run(async () => {
      await persist(names);
      if (name && inCol.length) { await Promise.all(inCol.map(x => saveQuestion(sid, { ...x, category: name }))); flash('Category renamed ✔'); }
    });
  };
  const fillStarters = () => { const next = names.map((v, i) => v.trim() || STARTERS[i]); setNames(next); run(() => persist(next)); };
  const set = (p: Partial<PrivateQuestion>) => draft && setDraft({ ...draft, ...p });
  const save = () => {
    if (!draft) return;
    const kind = draft.kind ?? 'text', hints = (draft.hints ?? []).map(h => h.trim()).filter(Boolean);
    if (!draft.prompt.trim()) return setProblem('Type the question teams will see on the TV.');
    if (kind === 'image' && !draft.imageData && !draft.imageUrl) return setProblem('Add the picture for this tile.');
    if (kind === 'hints' && hints.length < 2) return setProblem('Add at least 2 clues (4 is best).');
    if (!draft.answer.trim()) return setProblem('Type the answer so you can check it during the game.');
    setProblem(null);
    run(async () => {
      await saveQuestion(sid, { ...draft, kind, hints: kind === 'hints' ? hints : undefined, ...(kind === 'image' ? {} : { imageData: undefined, imageUrl: undefined }), category: names[draft.col ?? 0].trim() });
      setCell(null); setDraft(null); flash('Tile saved ✔');
    });
  };
  const filled = mine.length, kind = draft?.kind ?? 'text';

  return (<>
    <div className="jed-head"><b>{filled} of {COLS * POINTS.length} tiles written</b>
      <button type="button" onClick={fillStarters}>✨ Fill empty columns with starter categories</button></div>
    {err && <p className="err">⚠ {err}</p>}{saved && <p className="saved" role="status">{saved}</p>}{!cell && problem && <p className="err" role="alert">⚠ {problem}</p>}
    <div className="jed-grid">
      {names.map((n, c) => <label key={c} className="jed-cat"><input placeholder={`Category ${c + 1}`} value={n} maxLength={40} onChange={e => setNames(names.map((v, i) => i === c ? e.target.value : v))} onBlur={() => rename(c)} /></label>)}
      {POINTS.map(p => names.map((_, c) => {
        const x = at(c, p), on = cell?.col === c && cell.points === p;
        return <button key={`${c}-${p}`} type="button" className={`jed-cell ${x ? 'has' : ''} ${on ? 'on' : ''}`} onClick={() => open(c, p)}>
          <b>{p}</b><small>{x ? `${x.kind === 'image' ? '🖼 ' : x.kind === 'hints' ? '💡 ' : ''}${short(x.answer)}` : '＋ add'}</small></button>;
      }))}
    </div>
    <p className="hint">Rows are worth 100, 200, 300 and 400 points. Easy at the top, hard at the bottom.</p>

    {cell && draft && <div className="editor">
      <h4>{names[cell.col]} · {cell.points} points</h4>
      <div className="field"><span>What kind of tile is this?</span>
        <div className="pts-pick">{KINDS.map(([k, label]) => <button key={k} type="button" className={kind === k ? 'on' : ''} onClick={() => set({ kind: k, ...(k === 'hints' && !draft.prompt.trim() ? { prompt: 'Who am I?' } : {}) })}>{label}</button>)}</div></div>
      <label className="field"><span>{kind === 'hints' ? 'Question shown above the clues' : 'Question shown on the TV'}</span>
        <textarea rows={2} value={draft.prompt} onChange={e => set({ prompt: e.target.value })} /></label>
      {kind === 'image' && <div className="field"><span>Picture</span><PicturePicker q={draft} onChange={p => set(p)} /></div>}
      {kind === 'hints' && <div className="field"><span>Clues <small>(you reveal them one at a time)</small></span>
        {[0, 1, 2, 3].map(i => <input key={i} className="hint-in" placeholder={`Clue ${i + 1}`} value={draft.hints?.[i] ?? ''} onChange={e => { const h = [...(draft.hints ?? ['', '', '', ''])]; h[i] = e.target.value; set({ hints: h }); }} />)}</div>}
      <label className="field"><span>Answer <small>(only you will see this)</small></span><input value={draft.answer} onChange={e => set({ answer: e.target.value })} /></label>
      {problem && <p className="err" role="alert">⚠ {problem}</p>}
      <div className="row"><button className="big go" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save tile'}</button>
        <button className="big quiet" disabled={busy} onClick={() => { setCell(null); setDraft(null); setProblem(null); }}>Cancel</button></div>
      {at(cell.col, cell.points) && <button className="link danger" disabled={busy} onClick={() => confirm('Clear this tile?') && run(async () => { await deleteQuestion(sid, draft.id); setCell(null); setDraft(null); })}>Clear this tile</button>}
    </div>}
  </>);
}
