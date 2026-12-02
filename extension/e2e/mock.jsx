/**
 * Certuran — proprietary software. Part of the Certuran product.
 * Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved.
 * Contact: hello@owldev.limited · Licensed under PolyForm Internal Use 1.0.0 or PolyForm Strict 1.0.0 (see LICENSE).
 * NO WARRANTY; any warranty is void in particular upon modification of this file.
 *
 * Prüfstand: grobe NACHBILDUNG der ChatGPT-Mechanik (ProseMirror-Eingabe, verstecktes
 * Upload-Feld, React-Antwort mit Zeichen-Streaming, Kopieren-Button über navigator.clipboard).
 * Beweist nur, dass die Spike-Technik grundsätzlich trägt — NICHT, dass ChatGPT sie annimmt.
 */
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { DOMParser as PMParser } from 'prosemirror-model';
import { schema } from 'prosemirror-schema-basic';
import { history, undo, redo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap } from 'prosemirror-commands';

window.__attached = [];

function replyFor(userText) {
  const first = (art) => (userText.match(new RegExp(`\\[${art}_\\d+\\]`)) || [null])[0];
  const V = first('VORNAME'); const N = first('NACHNAME'); const T = first('TEL'); const E = first('EMAIL');
  if (!V && !N) return 'Gerne. In Ihrem Text kommen keine Platzhalter vor.';
  return [
    'Gerne, hier ist ein Entwurf:',
    `Lieber ${V},`,
    `vielen Dank für Ihre Nachricht, Herr ${N}. Ich habe **${N}s Akte** geprüft und melde mich unter ${T} bzw. ${E}.`,
    `Tolerante Formen: ${V?.slice(1, -1)} und ${V ? 'Vorname ' + V.match(/\d+/)[0] : ''}.`,
    'Viele Grüße',
  ].join('\n\n');
}

function Rich({ text }) {
  return text.split('\n\n').map((para, i) => (
    <p key={i}>{para.split(/(\*\*[^*]+\*\*)/).map((part, j) => (part.startsWith('**') && part.endsWith('**') ? <strong key={j}>{part.slice(2, -2)}</strong> : part))}</p>
  ));
}

function App() {
  const host = useRef(null);
  const viewRef = useRef(null);
  const [empty, setEmpty] = useState(true);
  const [files, setFiles] = useState([]);
  const [msgs, setMsgs] = useState([]);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    let targets = [];
    const enter = (e) => { if (!e.dataTransfer?.types?.includes('Files')) return; targets.push(e.target); setDragging(true); };
    const leave = (e) => { targets = targets.filter((t) => t !== e.target); if (!targets.length) setDragging(false); };
    // Wie ChatGPT: Datei-Drops werden überall auf der Seite angenommen, nicht nur im Editor
    const drop = (e) => {
      targets = []; setDragging(false);
      if (e.defaultPrevented || !e.dataTransfer?.files?.length || document.querySelector('#prompt-textarea')?.contains(e.target)) return;
      e.preventDefault(); addFiles(e.dataTransfer.files);
    };
    const over = (e) => e.preventDefault();
    document.addEventListener('dragenter', enter); document.addEventListener('dragleave', leave);
    document.addEventListener('drop', drop); document.addEventListener('dragover', over);
    window.__overlay = () => document.querySelector('#drop-overlay') !== null;
    return () => { document.removeEventListener('dragenter', enter); document.removeEventListener('dragleave', leave); document.removeEventListener('drop', drop); document.removeEventListener('dragover', over); };
  }, []);

  const addFiles = async (list) => {
    const arr = [...list];
    for (const f of arr) window.__attached.push({ name: f.name, type: f.type, text: await f.text() });
    setFiles((old) => [...old, ...arr.map((f) => (f.type.startsWith('image/') ? '🖼' : f.name))]);
  };

  useEffect(() => {
    const view = new EditorView(host.current, {
      state: EditorState.create({ schema, plugins: [history(), keymap({ 'Mod-z': undo, 'Mod-y': redo, 'Shift-Mod-z': redo }), keymap(baseKeymap)] }),
      attributes: { id: 'prompt-textarea' },
      handlePaste(v, event) {
        if (event.clipboardData?.files?.length) { addFiles(event.clipboardData.files); return true; }
        return false;
      },
      handleDrop(v, event) {
        if (event.dataTransfer?.files?.length) { event.preventDefault(); addFiles(event.dataTransfer.files); return true; }
        return false;
      },
      dispatchTransaction(tr) {
        view.updateState(view.state.apply(tr));
        setEmpty(view.state.doc.textContent.trim() === '');
      },
    });
    viewRef.current = view;
    window.__pm = view;
    // Wie ChatGPT (M0-Befund): Einfügen außerhalb des Editors wird als NEUES Ereignis an den Editor weitergeleitet.
    const forward = (e) => {
      if (view.dom.contains(e.target) || !e.clipboardData) return;
      e.preventDefault();
      view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: e.clipboardData, bubbles: true, cancelable: true }));
    };
    document.addEventListener('paste', forward);
    return () => { document.removeEventListener('paste', forward); view.destroy(); };
  }, []);

  const send = () => {
    const view = viewRef.current;
    const text = view.state.doc.textBetween(0, view.state.doc.content.size, '\n\n');
    view.dispatch(view.state.tr.delete(0, view.state.doc.content.size));
    const full = replyFor(text);
    const id = Date.now();
    setMsgs((m) => [...m, { id: id - 1, role: 'user', text }, { id, role: 'assistant', text: '', full }]);
    let i = 0;
    const timer = setInterval(() => {
      i = Math.min(full.length, i + 3);
      setMsgs((m) => m.map((x) => (x.id === id ? { ...x, text: full.slice(0, i) } : x)));
      if (i >= full.length) { clearInterval(timer); window.__streamDone = id; }
    }, 15);
  };

  return (
    <main>
      {dragging && <div id="drop-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(255,255,255,.85)', display: 'grid', placeItems: 'center' }}>Add anything</div>}
      <section id="thread">
        {msgs.map((m) => (
          <div key={m.id} className="msg" data-message-author-role={m.role}>
            {m.role === 'assistant' ? <Rich text={m.text} /> : <p>{m.text}</p>}
            {m.role === 'assistant' && <button className="copy" onClick={() => navigator.clipboard.writeText(m.full)}>Kopieren</button>}
          </div>
        ))}
      </section>
      <form id="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <div id="attachments">{files.map((n, i) => <span key={i} className="chip">{n}</span>)}</div>
        <div ref={host} />
        <input type="file" multiple hidden onChange={(e) => addFiles(e.target.files)} />
        <input type="file" accept="image/*" hidden />
        <button id="send" data-testid="send-button" disabled={empty}>Senden</button>
      </form>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
