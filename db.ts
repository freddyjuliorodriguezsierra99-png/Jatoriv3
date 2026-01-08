
import Dexie, { Table } from 'dexie';
import { TranslationRecord } from './types';

const dbInstance = new Dexie('LinguoSyncDB');

// Estructura optimizada para búsquedas rápidas
dbInstance.version(2).stores({
  translations: '++id, [sourceText+sourceLang+targetLang], sourceText, timestamp'
});

export const db = {
  translations: dbInstance.table<TranslationRecord>('translations'),

  // Busca una coincidencia exacta de la frase
  async findExact(text: string, from: string, to: string) {
    return await this.translations
      .where('[sourceText+sourceLang+targetLang]')
      .equals([text.trim().toLowerCase(), from, to])
      .first();
  },

  // Busca múltiples palabras a la vez para reconstrucción offline
  async findManyCached(words: string[], from: string, to: string) {
    const results = await this.translations
      .where('sourceText')
      .anyOf(words.map(w => w.trim().toLowerCase()))
      .and(r => (from === 'auto' || r.sourceLang === from) && r.targetLang === to)
      .toArray();
    
    const map = new Map<string, string>();
    results.forEach(r => map.set(r.sourceText.toLowerCase(), r.translatedText));
    return map;
  },

  async saveTranslation(record: TranslationRecord) {
    const normalizedText = record.sourceText.trim().toLowerCase();
    
    // Solo guardamos si no existe ya para ahorrar espacio
    const existing = await this.findExact(normalizedText, record.sourceLang, record.targetLang);
    if (!existing) {
      return await this.translations.add({
        ...record,
        sourceText: normalizedText
      });
    }
    return existing.id;
  },

  async getRecentHistory(limit = 30) {
    return await this.translations
      .orderBy('timestamp')
      .reverse()
      .limit(limit)
      .toArray();
  },

  async clearHistory() {
    return await this.translations.clear();
  }
};
