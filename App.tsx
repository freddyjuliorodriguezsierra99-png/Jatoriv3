
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { SUPPORTED_LANGUAGES, TranslationRecord } from './types';
import { db } from './db';
import { translateText, speakText } from './gemini';
import { 
  Languages, 
  Volume2, 
  Trash2, 
  ArrowRightLeft, 
  Copy, 
  Check, 
  Sparkles,
  Cloud,
  Database,
  Eraser,
  ArrowRight,
  Mic,
  MicOff,
  Info,
  WifiOff,
  Wifi
} from 'lucide-react';

const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

const App: React.FC = () => {
  const [isStarted, setIsStarted] = useState(false);
  const [sourceText, setSourceText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [sourceLang, setSourceLang] = useState('auto');
  const [targetLang, setTargetLang] = useState('es');
  const [detectedLang, setDetectedLang] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [history, setHistory] = useState<TranslationRecord[]>([]);
  const [isCopied, setIsCopied] = useState(false);
  const [fetchType, setFetchType] = useState<'cloud' | 'local' | 'hybrid' | null>(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const loadHistory = useCallback(async () => {
    const items = await db.getRecentHistory(30);
    setHistory(items);
  }, []);

  useEffect(() => {
    if (isStarted) loadHistory();
  }, [isStarted, loadHistory]);

  useEffect(() => {
    if (SpeechRecognition && isStarted) {
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = true;
      recognitionRef.current.interimResults = true;
      recognitionRef.current.lang = sourceLang === 'auto' ? 'es-ES' : sourceLang;

      recognitionRef.current.onresult = (event: any) => {
        let fullTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          fullTranscript += event.results[i][0].transcript;
        }
        setSourceText(prev => prev + fullTranscript);
      };

      recognitionRef.current.onerror = () => setIsListening(false);
      recognitionRef.current.onend = () => setIsListening(false);
    }
  }, [sourceLang, isStarted]);

  const toggleListening = () => {
    if (!SpeechRecognition) return alert("Navegador no compatible.");
    if (isListening) {
      recognitionRef.current.stop();
    } else {
      recognitionRef.current.start();
      setIsListening(true);
    }
  };

  const handleTranslate = async () => {
    const input = sourceText.trim();
    if (!input) return;

    setIsLoading(true);
    setFetchType(null);
    setDetectedLang(null);

    try {
      // 1. Intentar búsqueda exacta en base de datos local
      const exactMatch = await db.findExact(input, sourceLang, targetLang);
      
      if (exactMatch) {
        setTranslatedText(exactMatch.translatedText);
        setFetchType('local');
        setDetectedLang(exactMatch.sourceLang);
        setIsLoading(false);
        return;
      }

      // 2. Modo Offline: Reconstrucción palabra a palabra
      if (!isOnline) {
        const tokens: string[] = input.match(/[\wáéíóúñ]+|[^\w\s]|\s+/gi) || [];
        const wordsOnly = Array.from(new Set(tokens.filter(t => /[\wáéíóúñ]+/gi.test(t)).map(w => w.toLowerCase())));
        const localCache = await db.findManyCached(wordsOnly, sourceLang, targetLang);
        
        let reconstructed = '';
        let foundAny = false;
        
        tokens.forEach(token => {
          const lower = token.toLowerCase();
          if (localCache.has(lower)) {
            reconstructed += localCache.get(lower);
            foundAny = true;
          } else {
            reconstructed += token;
          }
        });

        if (foundAny) {
          setTranslatedText(reconstructed);
          setFetchType('hybrid');
        } else {
          setTranslatedText("Sin conexión: Frase no encontrada en memoria local.");
        }
        setIsLoading(false);
        return;
      }

      // 3. Modo Online: Gemini AI con extracción de mapa de palabras
      const response = await translateText(input, sourceLang, targetLang);
      setTranslatedText(response.translatedText);
      setDetectedLang(response.detectedSourceLang);
      setFetchType('cloud');

      // 4. Guardar frase completa
      await db.saveTranslation({
        sourceText: input,
        translatedText: response.translatedText,
        sourceLang: response.detectedSourceLang,
        targetLang: targetLang,
        timestamp: Date.now()
      });

      // 5. Guardar cada palabra individual para el diccionario offline
      if (response.wordMap && response.wordMap.length > 0) {
        for (const mapping of response.wordMap) {
          await db.saveTranslation({
            sourceText: mapping.original,
            translatedText: mapping.translated,
            sourceLang: response.detectedSourceLang,
            targetLang: targetLang,
            timestamp: Date.now()
          });
        }
      }

      await loadHistory();
    } catch (error) {
      console.error("Error:", error);
      setTranslatedText("Error de comunicación. Revisa tu conexión o API Key.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSpeak = async (text: string, lang: string) => {
    if (!text || !isOnline) {
      if (!isOnline) alert("La voz requiere conexión a internet.");
      return;
    }
    try {
      await speakText(text, lang);
    } catch (error) {
      console.error("TTS Error:", error);
    }
  };

  const swapLanguages = () => {
    if (sourceLang === 'auto') return;
    setSourceLang(targetLang);
    setTargetLang(sourceLang);
    setSourceText(translatedText);
    setTranslatedText('');
  };

  if (!isStarted) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-between p-10 text-center">
        <div className="flex-1 flex flex-col items-center justify-center space-y-8 animate-slide-up">
          <div className="relative">
            <div className="bg-blue-600 p-8 rounded-[3rem] text-white shadow-2xl shadow-blue-200">
              <Languages size={80} />
            </div>
            <div className="absolute -top-4 -right-4 bg-amber-400 text-white p-3 rounded-full shadow-lg">
              <Sparkles size={28} />
            </div>
          </div>
          <div className="space-y-4">
            <h1 className="text-6xl font-black tracking-tighter text-slate-900">LinguoSync</h1>
            <p className="text-slate-500 font-medium text-xl px-4 max-w-sm">
              Traductor inteligente con <span className="text-blue-600 font-bold">Memoria Híbrida</span>. Guarda cada palabra automáticamente.
            </p>
          </div>
        </div>

        <div className="w-full max-w-sm space-y-4 pb-12">
          <button 
            onClick={() => setIsStarted(true)}
            className="w-full bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold py-6 rounded-[2rem] shadow-xl shadow-blue-100 transition-all flex items-center justify-center gap-4 text-2xl"
          >
            Abrir App <ArrowRight size={32} />
          </button>
          
          <div className="flex items-center justify-center gap-2 py-2">
            {isOnline ? (
              <span className="flex items-center gap-2 text-emerald-600 text-xs font-bold uppercase tracking-widest bg-emerald-50 px-4 py-2 rounded-full">
                <Wifi size={14} /> Conectado
              </span>
            ) : (
              <span className="flex items-center gap-2 text-amber-600 text-xs font-bold uppercase tracking-widest bg-amber-50 px-4 py-2 rounded-full">
                <WifiOff size={14} /> Modo Offline
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="bg-white/90 backdrop-blur-2xl border-b sticky top-0 z-50 px-6 h-20 flex items-center justify-between">
        <div className="flex items-center gap-3" onClick={() => setIsStarted(false)}>
          <div className="bg-blue-600 p-2 rounded-xl text-white shadow-lg"><Languages size={24} /></div>
          <h1 className="text-xl font-black tracking-tight">LinguoSync</h1>
        </div>
        <div className="flex items-center gap-4">
          {!isOnline && <WifiOff className="text-amber-500" size={20} />}
          <button onClick={() => db.clearHistory().then(loadHistory)} className="text-slate-300 hover:text-red-500 transition-colors"><Trash2 size={24} /></button>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto p-5 space-y-6 pb-28">
        {/* Selector */}
        <div className="bg-white p-1 rounded-3xl shadow-sm border border-slate-100 flex items-center">
          <select value={sourceLang} onChange={(e) => setSourceLang(e.target.value)} className="flex-1 bg-transparent border-none py-5 px-4 text-sm font-black focus:ring-0 outline-none appearance-none text-center">
            {SUPPORTED_LANGUAGES.map(lang => <option key={lang.code} value={lang.code}>{lang.flag} {lang.name}</option>)}
          </select>
          <button onClick={swapLanguages} className="p-4 text-blue-600 active:rotate-180 transition-transform duration-500"><ArrowRightLeft size={22} /></button>
          <select value={targetLang} onChange={(e) => setTargetLang(e.target.value)} className="flex-1 bg-transparent border-none py-5 px-4 text-sm font-black focus:ring-0 outline-none appearance-none text-center">
            {SUPPORTED_LANGUAGES.filter(l => l.code !== 'auto').map(lang => <option key={lang.code} value={lang.code}>{lang.flag} {lang.name}</option>)}
          </select>
        </div>

        {/* Entrada */}
        <div className="bg-white rounded-[2.5rem] shadow-xl border border-slate-100 overflow-hidden flex flex-col">
          <div className="p-6 border-b flex items-center justify-between bg-slate-50/20">
            <span className="text-[10px] font-black text-slate-300 uppercase tracking-widest">Entrada de Texto</span>
            <div className="flex gap-4">
              <button onClick={() => setSourceText('')} className="p-2 text-slate-200 hover:text-slate-400"><Eraser size={22} /></button>
              <button onClick={toggleListening} className={`p-4 rounded-2xl transition-all ${isListening ? 'bg-red-500 text-white shadow-xl animate-pulse' : 'bg-slate-100 text-slate-500'}`}>
                {isListening ? <MicOff size={24} /> : <Mic size={24} />}
              </button>
            </div>
          </div>
          <textarea
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            placeholder="Escribe algo..."
            className="w-full p-8 text-2xl min-h-[180px] resize-none outline-none text-slate-800 font-bold"
          />
          <div className="p-6 bg-slate-50/10 flex justify-end">
             <button 
              onClick={handleTranslate} 
              disabled={isLoading || !sourceText.trim()} 
              className="bg-blue-600 hover:bg-blue-700 active:scale-95 text-white px-10 py-5 rounded-[2rem] font-black shadow-2xl flex items-center gap-4 transition-all"
            >
              {isLoading ? 'PROCESANDO...' : isOnline ? 'TRADUCIR (AI)' : 'TRADUCIR (SQL)'}
            </button>
          </div>
        </div>

        {/* Resultado */}
        <div className="bg-white rounded-[2.5rem] shadow-xl border border-slate-100 overflow-hidden flex flex-col">
          <div className="p-6 border-b flex items-center justify-between bg-slate-50/20">
            <div className="flex items-center gap-3">
              <span className="text-[10px] font-black text-slate-300 uppercase tracking-widest">Resultado</span>
              {fetchType && (
                <span className={`text-[10px] px-3 py-1.5 rounded-full font-black flex items-center gap-2 ${fetchType === 'local' ? 'bg-emerald-500 text-white' : fetchType === 'hybrid' ? 'bg-amber-500 text-white' : 'bg-blue-500 text-white'}`}>
                  {fetchType === 'local' ? <Database size={12} /> : fetchType === 'hybrid' ? <Database size={12} /> : <Cloud size={12} />}
                  {fetchType === 'local' ? 'MEMORIA SQL' : fetchType === 'hybrid' ? 'HÍBRIDO SQL' : 'INTELIGENCIA CLOUD'}
                </span>
              )}
            </div>
            <div className="flex gap-3">
              <button onClick={() => { navigator.clipboard.writeText(translatedText); setIsCopied(true); setTimeout(()=>setIsCopied(false),2000); }} className="p-3 text-slate-300">
                {isCopied ? <Check size={24} className="text-emerald-500" /> : <Copy size={24} />}
              </button>
              <button onClick={() => handleSpeak(translatedText, targetLang)} className="p-3 text-blue-600"><Volume2 size={32} /></button>
            </div>
          </div>
          <div className="p-10 text-3xl text-slate-900 font-black min-h-[140px] whitespace-pre-wrap">
            {isLoading ? <div className="animate-pulse h-8 bg-slate-100 rounded-full w-3/4"></div> : translatedText}
          </div>
        </div>

        {/* Historial */}
        <div className="space-y-4">
          <h2 className="text-[10px] font-black uppercase tracking-[0.4em] text-slate-400 px-2">Recientes en Memoria</h2>
          <div className="flex gap-4 overflow-x-auto pb-6 no-scrollbar snap-x">
            {history.map((record) => (
              <div 
                key={record.id} 
                className="flex-shrink-0 w-80 bg-white p-6 rounded-[2rem] border border-slate-50 shadow-lg snap-center cursor-pointer active:scale-95 transition-all"
                onClick={() => { setSourceText(record.sourceText); setTranslatedText(record.translatedText); setSourceLang(record.sourceLang); setTargetLang(record.targetLang); setFetchType('local'); }}
              >
                <div className="flex justify-between items-center mb-3">
                  <span className="text-[10px] font-black text-blue-600 bg-blue-50 px-3 py-1 rounded-lg uppercase">{record.sourceLang} → {record.targetLang}</span>
                  <Volume2 size={14} className="text-slate-300" />
                </div>
                <p className="font-bold text-slate-800 line-clamp-1">{record.sourceText}</p>
                <p className="text-slate-400 text-sm line-clamp-1">{record.translatedText}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Info Banner */}
        <div className="bg-slate-900 rounded-[2.5rem] p-8 text-white flex items-center gap-6 shadow-2xl">
           <div className="bg-white/10 p-4 rounded-2xl"><Info size={32} /></div>
           <div>
             <h3 className="text-lg font-black uppercase tracking-wider">Diccionario de Palabras</h3>
             <p className="text-slate-400 text-sm leading-relaxed">
               Cada traducción alimenta tu base de datos local palabra por palabra. Esto permite traducciones más precisas incluso sin internet.
             </p>
           </div>
        </div>
      </main>

      <footer className="p-10 text-center bg-white border-t">
        <p className="text-[10px] font-black text-slate-300 tracking-[0.6em] mb-2 uppercase">Developer</p>
        <p className="text-xl font-black text-slate-800 tracking-tight">Freddy J. Rodriguez Sierra</p>
      </footer>
    </div>
  );
};

export default App;
