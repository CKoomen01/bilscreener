import { useEffect, useRef, useState } from "react";
import { useApp } from "../lib/data.js";
import { runAgent } from "../lib/gemini.js";
import { DECLARATIONS, STEP_LABEL, createExecutor, systemPrompt } from "../lib/agent.js";
import { chatStore, settingsStore, useStore } from "../lib/store.js";
import { Markdown } from "./ui.jsx";

const IDEAS = ["Vis billige stasjonsvogner med firehjulsdrift i Rogaland", "Hva koster en Tesla Model Y fra 2022?", "Finn en elbil under 200 000 med lite kjørt", "Hvilken av de lagrede bør jeg se på først?"];

export default function Chat({ onClose }) {
  const { getCtx, setSettingsOpen } = useApp();
  const [chat, setChat] = useStore(chatStore);
  const [settings] = useStore(settingsStore);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const end = useRef(null), input = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [chat.msgs.length, busy]);
  useEffect(() => { input.current?.focus(); }, []);

  async function send(q) {
    q = q.trim();
    if (!q || busy) return;
    setText("");
    setBusy("Tenker");
    setChat(c => ({ ...c, msgs: [...c.msgs, { role: "user", text: q }] }));
    try {
      // Kutt bare ved egne spørsmål, ellers mister et verktøysvar kallet det hører til
      let old = chat.contents.slice(-40);
      old = old.slice(Math.max(0, old.findIndex(m => m.role === "user" && m.parts[0].text)));
      const ctx = getCtx();
      const extra = ctx.saved.length ? `\n\nLagrede finnkoder: ${ctx.saved.join(", ")}.` : "";
      const r = await runAgent({ system: systemPrompt(ctx) + extra, contents: [...old, { role: "user", parts: [{ text: q }] }], declarations: DECLARATIONS, execute: createExecutor(getCtx), onStep: s => setBusy(STEP_LABEL[s.name] || "Jobber") });
      setChat(c => ({ msgs: [...c.msgs, { role: "model", text: r.text }].slice(-60), contents: r.contents }));
    } catch (e) {
      setChat(c => ({ ...c, msgs: [...c.msgs, { role: "feil", text: e.message }] }));
    } finally { setBusy(""); }
  }

  return (
    <aside className="chat" aria-label="Assistent">
      <header><h2>Spør om bilene</h2>{chat.msgs.length > 0 && <button type="button" className="lenke liten" onClick={() => setChat({ msgs: [], contents: [] })}>Tøm</button>}<button type="button" className="lukk" aria-label="Lukk" onClick={onClose}>×</button></header>
      <div className="chat-logg" aria-live="polite">
        {!settings.apiKey ? <p>Assistenten bruker din egen Gemini-nøkkel, som bare lagres i denne nettleseren. <button type="button" className="lenke" onClick={() => setSettingsOpen(true)}>Legg inn nøkkelen</button></p>
          : !chat.msgs.length && <ul className="ideer">{IDEAS.map(i => <li key={i}><button type="button" onClick={() => send(i)}>{i}</button></li>)}</ul>}
        {chat.msgs.map((m, i) => <div key={i} className={`melding ${m.role}`}>{m.role === "model" ? <Markdown text={m.text} /> : m.text}</div>)}
        {busy && <p className="jobber">{busy} …</p>}
        <div ref={end} />
      </div>
      <form onSubmit={e => { e.preventDefault(); send(text); }}><input ref={input} value={text} onChange={e => setText(e.target.value)} placeholder="Skriv et spørsmål" aria-label="Spørsmål" disabled={!settings.apiKey} /><button className="knapp" disabled={!!busy || !settings.apiKey}>Send</button></form>
    </aside>
  );
}
