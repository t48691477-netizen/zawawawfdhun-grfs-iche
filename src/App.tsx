import {useEffect, useRef, useState} from 'react';
import {Check, Code2, Copy, Download, Play, Wrench} from 'lucide-react';

export default function App() {
  const [code, setCode] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [tab, setTab] = useState<'code' | 'play'>('code');
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/arena-fixed.html')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((txt) => {
        if (active) {
          setCode(txt);
          setLoading(false);
        }
      })
      .catch((err: Error) => {
        if (active) {
          setError(err.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCopy = async () => {
    if (!code) return;
    let ok = false;
    try {
      await navigator.clipboard.writeText(code);
      ok = true;
    } catch {
      if (textAreaRef.current) {
        textAreaRef.current.focus();
        textAreaRef.current.select();
        try {
          ok = document.execCommand('copy');
        } catch {
          ok = false;
        }
      }
    }
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleDownload = () => {
    if (!code) return;
    const blob = new Blob([code], {type: 'text/html;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'arena.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSelectAll = () => {
    if (textAreaRef.current) {
      textAreaRef.current.focus();
      textAreaRef.current.select();
    }
  };

  return (
    <div className="flex h-screen w-screen flex-col bg-[#0b0e1f] text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#121633] px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400">
            <Wrench className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold leading-tight text-white">Арена — исправленный файл</h1>
            <p className="text-xs text-slate-400">
              Исправлены незакрытый блок <code className="text-amber-300">if</code> в ИИ ботов и{' '}
              <code className="text-amber-300">wObj</code> в прицеле от 1-го лица
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-white/10 bg-black/30 p-1">
            <button
              type="button"
              onClick={() => setTab('code')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'code' ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Code2 className="h-4 w-4" />
              Готовый код
            </button>
            <button
              type="button"
              onClick={() => setTab('play')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'play' ? 'bg-rose-500 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Play className="h-4 w-4" />
              Проверить игру
            </button>
          </div>

          <button
            type="button"
            disabled={!code}
            onClick={handleCopy}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Скопировано!' : 'Скопировать всё'}
          </button>

          <button
            type="button"
            disabled={!code}
            onClick={handleDownload}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/15 disabled:opacity-40"
          >
            <Download className="h-4 w-4" />
            Скачать .html
          </button>
        </div>
      </header>

      <main className="relative flex-1 overflow-hidden p-3">
        {loading && (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            Загрузка исправленного файла...
          </div>
        )}
        {error && (
          <div className="flex h-full items-center justify-center text-sm text-rose-400">
            Ошибка загрузки: {error}
          </div>
        )}
        {!loading && !error && tab === 'code' && (
          <div className="flex h-full flex-col gap-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                Строк: {code.split('\n').length} · Размер: {(code.length / 1024).toFixed(1)} КБ
              </span>
              <button
                type="button"
                onClick={handleSelectAll}
                className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-slate-200 hover:bg-white/10"
              >
                Выделить весь текст
              </button>
            </div>
            <textarea
              ref={textAreaRef}
              readOnly
              value={code}
              spellCheck={false}
              className="h-full w-full resize-none rounded-xl border border-white/10 bg-[#070914] p-3 font-mono text-xs leading-relaxed text-slate-200 outline-none focus:border-rose-500/60"
            />
          </div>
        )}
        {!loading && !error && tab === 'play' && (
          <iframe
            title="Арена"
            src="/arena-fixed.html"
            className="h-full w-full rounded-xl border border-white/10 bg-[#0b0e1f]"
          />
        )}
      </main>
    </div>
  );
}
