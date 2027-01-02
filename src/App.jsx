import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppCtx, useData } from "./lib/data.js";
import { NO_FILTER, baseStore, compareStore, filtersStore, hiddenStore, notesStore, savedStore, searchesStore, settingsStore, sharedStore, useStore, votesStore } from "./lib/store.js";
import { changes, isHidden, markSeen, searchKey, snapshot, track, unseen } from "./lib/folg.js";
import { matches } from "./lib/logic.js";
import { dateY, num, today } from "./lib/format.js";
import { SYNC_URL } from "./config.js";
import { pull, push, validCode } from "./lib/shared.js";
import { bilder } from "./components/ui.jsx";
import Front from "./components/Front.jsx";
import Cars from "./components/Cars.jsx";
import Models from "./components/Models.jsx";
import Trends from "./components/Trends.jsx";
import Gone from "./components/Gone.jsx";
import Saved from "./components/Saved.jsx";
import Compare from "./components/Compare.jsx";
import Route from "./components/Route.jsx";
import Weekly from "./components/Weekly.jsx";
import Profile from "./components/Profile.jsx";
import { Join } from "./components/Shared.jsx";
import Detail from "./components/Detail.jsx";
import Chat from "./components/Chat.jsx";
import Settings from "./components/Settings.jsx";

const TABS = [["forside", "Forside"], ["ukens", "Ukens"], ["biler", "Biler"], ["kart", "Kart"], ["modeller", "Modeller"], ["utvikling", "Utvikling"], ["borte", "Borte"], ["lagret", "Lagret"]];
const VIEW = { forside: Front, ukens: Weekly, biler: Cars, kart: Cars, modeller: Models, utvikling: Trends, borte: Gone, lagret: Saved, sammenlign: Compare, rute: Route };

// Adressen er #fane eller #fane/finnkode, så tilbakeknappen og bokmerker virker
const readHash = () => {
  const [t, id] = window.location.hash.slice(1).split("/");
  return { tab: Object.hasOwn(VIEW, t) ? t : "forside", id: id || null, invite: t === "bli-med" && validCode(id) ? id : null };
};

export default function App() {
  const d = useData();
  const [{ tab, id, invite }, setRoute] = useState(readHash);
  const [filters, setFilters] = useStore(filtersStore);
  const [saved, setSaved] = useStore(savedStore);
  const [notes, setNotes] = useStore(notesStore);
  const [settings, setSettings] = useStore(settingsStore);
  const [votes, setVotes] = useStore(votesStore);
  const [shared, setShared] = useStore(sharedStore);
  const [compare, setCompare] = useStore(compareStore);
  const [searches, setSearches] = useStore(searchesStore);
  const [hidden, setHidden] = useStore(hiddenStore);
  const [base, setBase] = useStore(baseStore);
  const [onlyNews, setOnlyNews] = useState(false);
  const [toast, setToast] = useState(null);
  const [partner, setPartner] = useState(null);
  const [syncState, setSyncState] = useState("");
  const [ready, setReady] = useState(""); // koden der egen side av listen er hentet, så vi aldri skriver over den med en tom
  const [chat, setChat] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [sysDark, setSysDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);

  useEffect(() => {
    const on = () => setRoute(readHash());
    window.addEventListener("hashchange", on);
    const mq = matchMedia("(prefers-color-scheme: dark)"), dark = e => setSysDark(e.matches);
    mq.addEventListener("change", dark);
    return () => { window.removeEventListener("hashchange", on); mq.removeEventListener("change", dark); };
  }, []);
  const theme = settings.theme === "system" ? (sysDark ? "dark" : "light") : settings.theme;
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => { window.scrollTo(0, 0); }, [tab]);

  // Felles liste: hver person skriver bare sin egen side, så ingen kan overskrive den andre
  const { code, slot, name } = shared;
  useEffect(() => {
    if (!SYNC_URL || !code) { setPartner(null); setReady(""); return; }
    let on = true;
    const other = slot === "a" ? "b" : "a";
    const load = () => document.visibilityState === "visible" && pull(SYNC_URL, code, other).then(p => { if (on) { setPartner(p); setSyncState("ok"); } }).catch(() => on && setSyncState("feil"));
    pull(SYNC_URL, code, slot).then(p => {
      if (!on) return;
      if (p) { setVotes(v => ({ ...p.votes, ...v })); setSaved(l => [...new Set([...l, ...p.saved])]); }
      setReady(code);
    }).catch(() => on && setSyncState("feil"));
    load();
    const t = setInterval(load, 60000);
    document.addEventListener("visibilitychange", load);
    return () => { on = false; clearInterval(t); document.removeEventListener("visibilitychange", load); };
  }, [code, slot, setVotes, setSaved]);
  useEffect(() => {
    if (!SYNC_URL || !code || ready !== code) return;
    const t = setTimeout(() => push(SYNC_URL, code, slot, { name, votes, saved }).then(() => setSyncState("ok")).catch(() => setSyncState("feil")), 1500);
    return () => clearTimeout(t);
  }, [code, slot, name, votes, saved, ready]);
  const setVote = useCallback((x, v) => setVotes(({ [x]: old, ...rest }) => (old === v ? rest : { ...rest, [x]: v })), [setVotes]);

  const go = useCallback(t => { window.location.hash = t; }, []);
  const open = useCallback(x => { window.location.hash = `${readHash().tab}/${x}`; }, []);
  const close = useCallback(() => { window.location.hash = readHash().tab; }, []);
  // En lagret bil er aldri skjult, og en skjult bil er aldri lagret
  const toggleSaved = useCallback(x => { setSaved(l => (l.includes(x) ? l.filter(y => y !== x) : [x, ...l])); setHidden(l => l.filter(y => y !== x)); }, [setSaved, setHidden]);
  const unhide = useCallback(c => { const ids = [c.id, ...(c.also || [])]; setHidden(l => l.filter(y => !ids.includes(y))); setToast(null); }, [setHidden]);
  const hide = useCallback(c => { setHidden(l => [c.id, ...l.filter(y => y !== c.id)]); setToast({ text: `${c.name} er skjult`, undo: () => unhide(c) }); }, [setHidden, unhide]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 8000); return () => clearTimeout(t); }, [toast]);
  // En bil med flere annonser finnes på alle finnkodene sine
  const byId = useMemo(() => new Map([...(d.gone || []).map(c => [c.id, c]), ...(d.cars || []).flatMap(c => [...c.also.map(x => [x, c]), [c.id, c]])]), [d.cars, d.gone]);

  // Skjulte biler er borte fra lister og kart, men teller fortsatt som lignende biler og i markedstallene
  const shown = useMemo(() => { if (!d.cars || !hidden.length) return d.cars; const h = new Set(hidden); return d.cars.filter(c => !isHidden(c, h)); }, [d.cars, hidden]);
  useEffect(() => { if (d.cars) setBase(b => track(b, saved, byId)); }, [d.cars, saved, byId, setBase]);
  const nMoved = useMemo(() => (d.cars ? unseen(base, byId).length : 0), [d.cars, base, byId]);
  const seeSaved = useCallback(() => setBase(b => markSeen(b, byId)), [byId, setBase]);

  const hits = useCallback(f => d.cars.filter(c => matches(c, f, today())), [d.cars]);
  const saveSearch = useCallback(f => setSearches(l => [{ key: searchKey(f), f, seen: snapshot(hits(f)), at: today(), news: null }, ...l.filter(s => s.key !== searchKey(f))]), [hits, setSearches]);
  const dropSearch = useCallback(key => setSearches(l => l.filter(s => s.key !== key)), [setSearches]);
  // Nyhetene blir liggende på søket til det kommer nye, så de tåler at siden lastes på nytt
  const openSearch = useCallback(s => {
    const f = { ...NO_FILTER, ...s.f }, all = hits(f), h = new Set(hidden), ids = changes(all.filter(c => !isHidden(c, h)), s.seen), any = Object.keys(ids).length > 0;
    setSearches(l => l.map(x => (x.key === s.key ? { ...x, seen: snapshot(all), at: today(), news: any ? { since: x.at, ids } : x.news } : x)));
    setOnlyNews(any);
    setFilters(f);
    window.location.hash = "biler";
  }, [hits, hidden, setSearches, setFilters]);

  const ctx = { ...d, shown, hidden, hide, unhide, base, seeSaved, searches, saveSearch, dropSearch, openSearch, onlyNews, setOnlyNews, tab, filters, setFilters, saved, toggleSaved, notes, setNotes, votes, setVote, shared, setShared, partner, syncState, compare, setCompare, byId, go, open, close, theme, setSettingsOpen, setProfileOpen };
  const ref = useRef(ctx);
  ref.current = ctx;
  ctx.getCtx = useCallback(() => ref.current, []);

  const View = VIEW[tab], car = id && byId.get(id);
  const front = d.cars && (tab === "forside" || (tab === "ukens" && d.weeks?.length));
  const navTab = tab === "sammenlign" || tab === "rute" ? "lagret" : tab;
  return (
    <AppCtx.Provider value={ctx}>
      <a className="hopp" href="#innhold" onClick={e => { e.preventDefault(); document.getElementById("innhold").focus(); }}>Hopp til innholdet</a>
      <header className={`topp ${front ? "over-bilde" : ""}`}>
        <a className="ordmerke" href="#forside">Bilscreener <span>Sør-Norge</span></a>
        <nav aria-label="Faner">{TABS.map(([t, n]) => <a key={t} href={`#${t}`} aria-current={navTab === t ? "page" : undefined}>{n}{t === "lagret" && saved.length > 0 && <sup>{saved.length}</sup>}{t === "lagret" && nMoved > 0 && <span className="endret">{num(nMoved)} endret</span>}</a>)}</nav>
        <div className="topp-valg"><button type="button" onClick={() => setChat(c => !c)} aria-expanded={chat}>Spør</button><button type="button" aria-label={theme === "dark" ? "Bytt til lyst" : "Bytt til mørkt"} onClick={() => setSettings(s => ({ ...s, theme: theme === "dark" ? "light" : "dark" }))}>{theme === "dark" ? "Lyst" : "Mørkt"}</button></div>
      </header>
      <main id="innhold" tabIndex={-1}>
        {d.error ? <div className="side"><h1 className="tittel">Fikk ikke hentet bilene</h1><p>{d.error}. Prøv å laste siden på nytt.</p></div>
          : !d.cars ? <div className="side"><p className="tom" role="status">Henter bilene …</p></div>
          : <View key={tab === "kart" ? "biler" : tab} map={tab === "kart"} />}
      </main>
      <footer className="bunn">
        <p>{d.meta && <>Oppdatert {dateY(d.meta.updated)}. {num(d.meta.count)} biler til salgs, {num(d.meta.read)} annonser lest.{d.meta.stale && ` Siste innhenting var ikke fullstendig for ${d.meta.failed.join(", ")}.`}</>}</p>
        <p>Annonsepriser fra Finn, ikke salgspriser. Andre kilder: SSB, hvakosterstrommen.no og OpenStreetMap.</p>
        <details><summary>Bilder</summary><ul>{Object.entries(bilder).map(([k, b]) => <li key={k}><a href={b.page} target="_blank" rel="noreferrer">{b.alt}</a>, {b.credit}, {b.license}</li>)}</ul></details>
        <div className="knapper"><button type="button" className="lenke" onClick={() => setProfileOpen(true)}>Kjøreprofil</button><button type="button" className="lenke" onClick={() => setSettingsOpen(true)}>Innstillinger</button></div>
      </footer>
      {toast && <div className="toast" role="status">{toast.text}<button type="button" onClick={toast.undo}>Angre</button></div>}
      {car && <Detail key={car.id} c={car} />}
      {invite && SYNC_URL && invite !== code && <Join code={invite} onDone={() => go("lagret")} />}
      {chat && <Chat onClose={() => setChat(false)} />}
      {settingsOpen && <Settings onClose={() => setSettingsOpen(false)} />}
      {profileOpen && <Profile onClose={() => setProfileOpen(false)} />}
    </AppCtx.Provider>
  );
}
