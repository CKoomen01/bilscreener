import { useState } from "react";
import { listModels } from "../lib/gemini.js";
import { settingsStore, useStore } from "../lib/store.js";
import { Choice, Dialog } from "./ui.jsx";

export default function Settings({ onClose }) {
  const [s, set] = useStore(settingsStore);
  const [key, setKey] = useState(s.apiKey);
  const [msg, setMsg] = useState("");
  const save = async e => {
    e.preventDefault();
    const k = key.trim();
    if (!k) { set(x => ({ ...x, apiKey: "", models: [] })); return setMsg("Nøkkelen er fjernet."); }
    setMsg("Sjekker nøkkelen …");
    try { const models = await listModels(k); set(x => ({ ...x, apiKey: k, models })); setMsg("Nøkkelen virker og er lagret i denne nettleseren."); }
    catch (err) { setMsg(err.message); }
  };
  return (
    <Dialog label="Innstillinger" className="smal" onClose={onClose}>
      <button type="button" className="lukk" onClick={onClose} aria-label="Lukk">×</button>
      <h2>Innstillinger</h2>
      <Choice label="Utseende" options={[["system", "Som maskinen"], ["light", "Lyst"], ["dark", "Mørkt"]]} value={s.theme} onChange={theme => set(x => ({ ...x, theme }))} />
      <form className="rad felter" onSubmit={save}><label>Gemini-nøkkel<input type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} /></label><button className="knapp">Lagre</button></form>
      {msg && <p role="status">{msg}</p>}
      <p className="fotnote">Nøkkelen sendes bare til Google. Du lager den gratis i <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio</a>.</p>
    </Dialog>
  );
}
