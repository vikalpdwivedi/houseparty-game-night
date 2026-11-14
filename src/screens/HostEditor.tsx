import { useRef, useState } from 'react';
import { HOST_PERSONAS, type UiSession } from '../components/liveSession';
import { MAX_IMAGE_DATA, deleteQuestion, importQuestions, newId, saveQuestion, type PrivateQuestion } from '../game';
import { GAME_REGISTRY } from '../shared/gameRegistry';
import { JeopardyEditor } from './HostJeopardyEditor';
import { useRun } from './hostShared';

/** Shrinks a picture in the browser so it fits comfortably in the database (no paid storage needed). */
export async function pictureToDataUrl(file: File): Promise<string> {
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('Could not read that picture. Try a JPG or PNG.'); }
  for (const [max, quality] of [[900, 0.82], [720, 0.75], [560, 0.7], [420, 0.65]] as const) {
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas'); canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', quality);
    if (url.length <= MAX_IMAGE_DATA) return url;
  }
  throw new Error('That picture is too detailed to store. Try a smaller one.');
}

export function PicturePicker({ q, onChange }: { q: PrivateQuestion; onChange: (p: Pick<PrivateQuestion, 'imageData' | 'imageUrl'>) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [over, setOver] = useState(false);
  const src = q.imageData ?? q.imageUrl;
  const take = async (f?: File) => {
    if (!f) return; setBusy(true); setErr(null);
    try { onChange({ imageData: await pictureToDataUrl(f), imageUrl: undefined }); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="picker">
      <input ref={input} type="file" accept="image/*" hidden onChange={e => { void take(e.target.files?.[0]); e.target.value = ''; }} />
      {src ? <div className="picker-has"><img src={src} alt="Chosen picture" />
        <div className="row"><button onClick={() => input.current?.click()}>Change picture</button><button className="link" onClick={() => onChange({ imageData: undefined, imageUrl: undefined })}>Remove picture</button></div></div>
        : <button type="button" className={`drop ${over ? 'over' : ''}`} disabled={busy} onClick={() => input.current?.click()}
            onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]); }}>
            <span className="drop-ico">📷</span><b>{busy ? 'Getting your picture ready…' : 'Add a picture'}</b><small>Tap to choose one from your phone or computer — or drop it here</small></button>}
      {err && <p className="err">⚠ {err}</p>}
      {!src && <details className="link-opt"><summary>Or use a link from the internet instead</summary>
        <input placeholder="https://…" onBlur={e => e.target.value.trim() && onChange({ imageUrl: e.target.value.trim(), imageData: undefined })} /></details>}
    </div>
  );
}

const POINTS = [100, 200, 300, 400, 500];

export function HostEditor({ sid, s, bank }: { sid: string; s: UiSession; bank: Record<string, PrivateQuestion> }) {
  const { busy, err, run } = useRun();
  const rounds = s.match.roundOrder.map(id => s.match.rounds[id]);
  const [roundId, setRoundId] = useState(rounds[0]?.id ?? '');
  const [editing, setEditing] = useState<PrivateQuestion | null>(null);
  const [problem, setProblem] = useState<string | null>(null), [saved, setSaved] = useState<string | null>(null);
  const [src, setSrc] = useState(''), [fmt, setFmt] = useState<'json' | 'csv'>('csv');
  const round = s.match.rounds[roundId], type = round?.gameType ?? 'trivia';
  const list = Object.values(bank).filter(x => x.roundId === roundId);
  const categories = [...new Set(list.map(x => x.category).filter(Boolean))] as string[];
  const isNew = !!editing && !bank[editing.id];
  const blank = (): PrivateQuestion => ({ id: `q-${newId().slice(0, 8)}`, roundId, prompt: type === 'flags' ? 'Which country does this flag belong to?' : '', answer: '', basePoints: GAME_REGISTRY[type].defaultBasePoints });
  const set = (p: Partial<PrivateQuestion>) => editing && setEditing({ ...editing, ...p });

  const save = () => {
    if (!editing) return;
    const q = editing, need = (ok: unknown, msg: string) => { if (!ok) throw new Error(msg); };
    setProblem(null);
    try {
      if (type === 'trivia') { need(q.subjectHostId, 'Choose which host this question is about.'); need(q.prompt.trim(), 'Type the question.'); need(q.answer.trim(), 'Type the answer so you can check it during the game.'); }
      if (type === 'photo') need(q.prompt.trim(), 'Type what teams should find a photo of (for example “a sunset”).');
      if (type === 'flags') { need(q.imageData || q.imageUrl, 'Add a picture of the flag.'); need(q.answer.trim(), 'Type the correct answer (the country).'); }
      if (type === 'jeopardy') { need(q.category?.trim(), 'Type a category (a column on the board).'); need(q.prompt.trim(), 'Type the question.'); need(q.answer.trim(), 'Type the answer.'); }
      need(q.basePoints > 0, 'Points must be more than 0.');
    } catch (e) { setProblem((e as Error).message); return; }
    run(async () => {
      await saveQuestion(sid, { ...q, answer: type === 'photo' ? q.prompt : q.answer, prompt: q.prompt.trim(), ...(q.category ? { category: q.category.trim() } : {}) });
      setEditing(null); setSaved(isNew ? 'Question added ✔' : 'Changes saved ✔'); setTimeout(() => setSaved(null), 2500);
    });
  };

  const preview = (x: PrivateQuestion) => type === 'flags' ? x.answer : x.prompt;
  const hostName = (id?: string) => HOST_PERSONAS.find(h => h.id === id)?.displayName;

  return (
    <section className="panel editor-panel"><h3>Questions</h3>
      <p className="hint">Pick a game, then add its questions. Only you can see these until a question is shown on the TV.</p>
      <div className="game-chips">{rounds.map(r => <button key={r.id} className={r.id === roundId ? 'on' : ''} onClick={() => { setRoundId(r.id); setEditing(null); setProblem(null); }}>
        <b>{r.title}</b><small>{Object.values(bank).filter(x => x.roundId === r.id).length === 1 ? '1 question' : `${Object.values(bank).filter(x => x.roundId === r.id).length} questions`}</small></button>)}</div>
      {err && <p className="err">⚠ {err}</p>}
      {saved && <p className="saved" role="status">{saved}</p>}

      {type === 'rapid' && <p className="hint">Rapid Fire needs no questions here — Sejal reads them aloud. Set the time and points on the “Run the game” tab.</p>}
      {type === 'jeopardy' && <JeopardyEditor sid={sid} roundId={roundId} bank={bank} />}
      {type !== 'jeopardy' && type !== 'rapid' && !editing && <>
        <div className="qcards">{list.map(x => (
          <button key={x.id} className="qcard" onClick={() => { setEditing(x); setProblem(null); }}>
            {(x.imageData ?? x.imageUrl) && <img src={x.imageData ?? x.imageUrl} alt="" />}
            <span className="qmeta">{type === 'trivia' && hostName(x.subjectHostId)}{type === 'jeopardy' && x.category}</span>
            <span className="qtext">{preview(x)}</span><b className="qpts">{x.basePoints} pts</b><span className="qedit">Edit</span>
          </button>))}</div>
        {!list.length && <p className="empty">No questions in {round?.title} yet.</p>}
        <button className="big go" onClick={() => { setEditing(blank()); setProblem(null); }}>＋ Add a question to {round?.title}</button>
      </>}

      {type !== 'jeopardy' && type !== 'rapid' && editing && <div className="editor">
        <h4>{isNew ? 'New question' : 'Edit question'} · {round?.title}</h4>
        {type === 'trivia' && <div className="field"><span>Which host is this question about?</span>
          <div className="host-pick">{HOST_PERSONAS.map(h => <button key={h.id} type="button" className={editing.subjectHostId === h.id ? 'on' : ''} onClick={() => set({ subjectHostId: h.id })}><img src={h.imagePath} alt="" />{h.displayName}</button>)}</div></div>}
        {type === 'jeopardy' && <label className="field"><span>Category <small>(a column on the board, e.g. “Bollywood”)</small></span>
          <input list="cats" value={editing.category ?? ''} onChange={e => set({ category: e.target.value })} /><datalist id="cats">{categories.map(c => <option key={c} value={c} />)}</datalist></label>}
        {type === 'photo'
          ? <label className="field"><span>What should teams find a photo of?</span><input placeholder="e.g. A sunset" value={editing.prompt} onChange={e => set({ prompt: e.target.value })} /></label>
          : <label className="field"><span>{type === 'flags' ? 'Question shown on the TV' : 'Question'}</span><textarea rows={2} value={editing.prompt} onChange={e => set({ prompt: e.target.value })} /></label>}
        {(type === 'flags' || type === 'jeopardy') && <div className="field"><span>{type === 'flags' ? 'Picture of the flag' : 'Picture or meme'} {type === 'jeopardy' && <small>(optional)</small>}</span>
          <PicturePicker q={editing} onChange={p => set(p)} /></div>}
        {type !== 'photo' && <label className="field"><span>Answer <small>(only you will see this)</small></span><input value={editing.answer} onChange={e => set({ answer: e.target.value })} /></label>}
        <div className="field"><span>Points</span>
          <div className="pts-pick">{POINTS.map(p => <button key={p} type="button" className={editing.basePoints === p ? 'on' : ''} onClick={() => set({ basePoints: p })}>{p}</button>)}
            <label className="inline">other <input type="number" min={10} step={10} value={editing.basePoints} onChange={e => set({ basePoints: Math.max(0, +e.target.value) })} /></label></div></div>
        {problem && <p className="err" role="alert">⚠ {problem}</p>}
        <div className="row"><button className="big go" disabled={busy} onClick={save}>{busy ? 'Saving…' : isNew ? 'Add question' : 'Save changes'}</button>
          <button className="big quiet" disabled={busy} onClick={() => { setEditing(null); setProblem(null); }}>Cancel</button></div>
        {!isNew && <button className="link danger" disabled={busy} onClick={() => confirm('Delete this question? This cannot be undone.') && run(async () => { await deleteQuestion(sid, editing.id); setEditing(null); })}>Delete this question</button>}
      </div>}

      {type !== 'jeopardy' && type !== 'rapid' && <details className="more"><summary>Import many questions from a spreadsheet <small>(advanced)</small></summary>
        <p className="hint">Paste CSV with the header <code>id,roundId,prompt,answer,basePoints[,category,imageUrl,subjectHostId]</code>. This game’s roundId is <code>{roundId}</code>.</p>
        <div className="row"><select value={fmt} onChange={e => setFmt(e.target.value as 'json' | 'csv')}><option value="csv">CSV</option><option value="json">JSON</option></select>
          <button disabled={busy || !src.trim()} onClick={() => run(async () => { setSaved(`Imported ${await importQuestions(sid, src, fmt)} questions ✔`); setSrc(''); })}>Import</button></div>
        <textarea className="name-input" value={src} onChange={e => setSrc(e.target.value)} placeholder="Paste CSV/JSON here" />
      </details>}
    </section>
  );
}
